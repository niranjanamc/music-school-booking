const jwt = require('jsonwebtoken');
const { User } = require('../models');
require('dotenv').config();

/**
 * Verify JWT token and attach user to req.user
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : req.cookies?.token;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findByPk(payload.userId, {
      attributes: { exclude: ['password_hash', 'temp_password'] },
    });

    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    req.user = user;
    req.tenantId = user.tenant_id;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

/**
 * Require specific roles
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

/**
 * Require school admin or super admin
 */
const requireAdmin = requireRole('school_admin', 'super_admin');

/**
 * Require teacher, school admin, or super admin
 */
const requireTeacherOrAdmin = requireRole('teacher', 'school_admin', 'super_admin');

/**
 * Super admin only
 */
const requireSuperAdmin = requireRole('super_admin');

/**
 * Ensure the request targets the user's own tenant (or super admin bypasses)
 */
function requireTenant(req, res, next) {
  if (req.user.role === 'super_admin') return next();
  if (!req.user.tenant_id) {
    return res.status(403).json({ error: 'No school assigned to your account' });
  }
  next();
}

/**
 * Generate JWT token for a user
 */
function generateToken(userId) {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

module.exports = {
  authenticate,
  requireRole,
  requireAdmin,
  requireTeacherOrAdmin,
  requireSuperAdmin,
  requireTenant,
  generateToken,
};
