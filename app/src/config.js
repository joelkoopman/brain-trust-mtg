// Firebase web config (public by design; access is enforced by database rules + Google sign-in allowlist).
export const FIREBASE_CONFIG = (typeof location !== 'undefined' && /[?&]local=1/.test(location.search)) ? {} : {
  apiKey: 'AIzaSyAfzW-nDlGkwlcdq9k-lp-oXx9wy7sA8tA',
  authDomain: 'brain-trust-mtg.firebaseapp.com',
  databaseURL: 'https://brain-trust-mtg-default-rtdb.firebaseio.com',
  projectId: 'brain-trust-mtg',
  storageBucket: 'brain-trust-mtg.firebasestorage.app',
  messagingSenderId: '765853996911',
  appId: '1:765853996911:web:cc67424ebc96a9db9cba9a',
};
export const ADMIN_EMAIL = 'joelkoopman@gmail.com';
export const APP_NAME = 'Brain Trust MTG';
