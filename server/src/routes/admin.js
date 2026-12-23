const router = require('express').Router();
const User = require('../models/User');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const { protect, adminOnly } = require('../middleware/auth');
router.use(protect, adminOnly);
router.get('/summary', async (_req, res, next) => {
  try { const [students, buses, routes] = await Promise.all([User.countDocuments({ role: 'student' }), Bus.countDocuments(), Route.countDocuments()]); res.json({ students, buses, routes }); }
  catch (e) { next(e); }
});
router.get('/students', async (_req, res, next) => { try { const students = await User.find({ role: 'student' }).sort({ createdAt: -1 }); res.json({ students: students.map(u => u.toSafeJSON()) }); } catch (e) { next(e); } });
module.exports = router;
