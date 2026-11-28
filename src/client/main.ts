import { Capacitor } from '@capacitor/core';
import './styles.css';
import { GymCountApp } from './app';
import { initOtaBootGuard } from './ota-updater';

initOtaBootGuard();

if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const root = document.getElementById('app');
if (root) {
  new GymCountApp(root);
}
