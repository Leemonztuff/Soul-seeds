async (page) => {
  await page.waitForSelector('[data-testid=monster-seed-canvas]', { timeout: 15000 });
  await page.waitForTimeout(600);

  // Incubate 2nd monster
  await page.getByRole('button', { name: 'Incubadora' }).click({ force: true });
  await page.waitForTimeout(250);
  await page.locator('button[aria-label^="8 "]').click({ force: true });
  await page.waitForTimeout(100);
  await page.locator('button:has-text("Incubar semilla")').click({ force: true });
  await page.waitForTimeout(2800);
  await page.getByRole('button', { name: 'Volver al mundo' }).click({ force: true });
  await page.waitForTimeout(250);

  // Enter Wild Frog
  await page.evaluate(() => window.__monsterSeedApp.teleportTo(3.4, -5.8));
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(400);

  let steps = 0;
  let lastLog = [];
  while (steps < 45) {
    const info = await page.evaluate(() => {
      const s = window.__monsterSeedApp.getState();
      const cs = s.combatState;
      if (!cs) return { over: true };
      const active = cs.units.find((u) => u.unitId === cs.activeUnitId);
      const sum = cs.units.find((u) => u.isSummoner && u.alive);
      const enemies = cs.units.filter((u) => u.team === 'enemy' && u.alive);
      const adjEnemy = sum ? enemies.find((e) => Math.abs(e.gx - sum.gx) + Math.abs(e.gz - sum.gz) <= 1) : null;
      return {
        over: cs.isOver,
        winner: cs.winner,
        isSumTurn: Boolean(active?.isSummoner),
        canAct: Boolean(active?.isSummoner && !active.hasActed),
        canMove: Boolean(active?.isSummoner && !active.hasMoved),
        sumHp: sum?.hp ?? 0,
        adjEnemyName: adjEnemy ? adjEnemy.name : null,
        deployed: cs.units.filter((u) => u.team === 'player' && !u.isSummoner && u.alive).length,
        queued: cs.summonQueue.length,
        monsters: s.monsters.filter((m) => !m.isDead).map((m) => m.name),
        log: cs.log,
      };
    });
    lastLog = info.log ?? lastLog;
    if (info.over) return { winner: info.winner, steps, log: lastLog.slice(-16) };
    if (info.isSumTurn) {
      if (info.canAct && info.deployed + info.queued < 2) {
        await page.locator('button:visible:has-text("Invocar")').click({ force: true });
        await page.waitForTimeout(100);
        let summoned = false;
        for (const mName of info.monsters) {
          const btn = page.locator('button:visible', { hasText: mName }).first();
          if ((await btn.count()) && (await btn.isEnabled())) {
            await btn.click({ force: true });
            await page.waitForTimeout(100);
            const tBtn = page.locator('button:visible').filter({ hasText: /\(\d,\d\)/ }).first();
            if (await tBtn.count()) {
              await tBtn.click({ force: true });
              summoned = true;
            }
            break;
          }
        }
        if (!summoned) {
          const cBtn = page.getByRole('button', { name: 'Cancelar' });
          if (await cBtn.count()) await cBtn.click({ force: true });
        }
        await page.waitForTimeout(150);
      } else if (info.canAct && info.adjEnemyName) {
        await page.getByRole('button', { name: 'Atacar', exact: true }).click({ force: true });
        await page.waitForTimeout(100);
        const atkTarget = page.locator('button:visible', { hasText: info.adjEnemyName }).first();
        if (await atkTarget.count()) await atkTarget.click({ force: true });
        await page.waitForTimeout(150);
      }
      await page.getByRole('button', { name: 'Finalizar turno' }).click({ force: true });
    }
    await page.waitForTimeout(280);
    steps++;
  }
  return { winner: 'timeout', steps, log: lastLog.slice(-16) };
}
