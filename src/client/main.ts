import './styles.css';
import { GymCountApp } from './app';
import { initOtaBootGuard } from './ota-updater';

initOtaBootGuard();

const root = document.getElementById('app');
if (root) {
  new GymCountApp(root);
}
