'use strict';

const crypto = require('node:crypto');

/**
 * Hash de senha com scrypt (disponível no Node/Electron, sem dependências).
 * Formato persistido: scrypt$N$r$p$saltHex$hashHex
 */

const PARAMS = { N: 16384, r: 8, p: 1, keyLength: 64 };

/**
 * @param {string} password
 * @returns {string} hash serializado
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(password), salt, PARAMS.keyLength, {
    N: PARAMS.N,
    r: PARAMS.r,
    p: PARAMS.p,
  });
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('hex'), derived.toString('hex')].join('$');
}

/**
 * @param {string} password
 * @param {string} stored hash serializado
 * @returns {boolean}
 */
function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltHex, hashHex] = parts;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const derived = crypto.scryptSync(String(password), salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Regras mínimas de senha, usadas na criação/ troca. */
function validatePasswordStrength(password) {
  const text = String(password || '');
  if (text.length < 4) return 'A senha deve ter pelo menos 4 caracteres.';
  if (text.length > 128) return 'A senha deve ter no máximo 128 caracteres.';
  return null;
}

module.exports = { hashPassword, verifyPassword, validatePasswordStrength };
