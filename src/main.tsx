import './index.css';
import { applyCssPaletteVars } from './core/palette';
import { startMonsterSeedApp } from './core/MonsterSeedApp';

applyCssPaletteVars();

const rootEl = document.getElementById('root');
if (rootEl) {
  startMonsterSeedApp(rootEl);
}
