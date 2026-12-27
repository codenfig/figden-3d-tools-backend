const jwt = require('jsonwebtoken');
const { getJwtConfig } = require('./auth.utils');
const User = require('../users/user.model');

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return res.status(401).json({ success: false, message: 'Authentication required.' });
    const { accessSecret } = getJwtConfig();
    const payload = jwt.verify(token, accessSecret, { algorithms: ['HS256'] });
    const user = await User.findByPk(payload.sub, { attributes: ['id', 'fullName', 'email', 'role', 'status'] });
    if (!user || user.status !== 'ACTIVE') return res.status(401).json({ success: false, message: 'Account is unavailable.' });
    req.user = user;
    return next();
  } catch (_error) {
    return res.status(401).json({ success: false, message: 'Invalid or expired access token.' });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

module.exports = { authenticate, authorize };
