'use strict';

const pkg = require('../package.json');

/** Metadados do aplicativo compartilhados entre main, renderer e empacotador. */
const APP_NAME = pkg.productName || 'PDV Fácil';
const APP_VERSION = pkg.version || '1.1.0';
const BUILD_TARGET = 'electron-desktop';

module.exports = { APP_NAME, APP_VERSION, BUILD_TARGET };
