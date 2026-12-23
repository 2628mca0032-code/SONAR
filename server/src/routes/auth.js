const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Route = require('../models/Route');
async function validStudent(student) {
  const { phone, roll, department, routeId, stop }=student;
  if (!String(roll||'').trim() || !String(department||'').trim() ||
      !/^\d{10}$/.test(String(phone||'').replace(/\D/g,''))) return false;
  if(typeof routeId!=='string'||typeof stop!=='string'||!stop)return false;
  return Boolean(await Route.exists({routeId,active:{$ne:false},'stops.name':stop}));
}
const { protect } = require('../middleware/auth');

function tokenFor(user) { return jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' }); }
router.post('/register', async (req, res, next) => {
  try {
    const { name, email, phone, roll, department, stop, routeId, password } = req.body;
    if (!name || !email || !password || password.length < 6) return res.status(400).json({ message: 'Name, email and a password of at least 6 characters are required.' });
    if(!await validStudent(req.body))return res.status(400).json({message:'Please check student information and boarding stop.'});
    const exists = await User.findOne({ email: String(email).toLowerCase() });
    if (exists) return res.status(409).json({ message: 'An account with this email already exists.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, phone, roll, department, stop, routeId, passwordHash });
    res.status(201).json({ token: tokenFor(user), user: user.toSafeJSON() });
  } catch (err) { next(err); }
});
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: String(email || '').toLowerCase() });
    if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) return res.status(401).json({ message: 'Invalid email or password.' });
    res.json({ token: tokenFor(user), user: user.toSafeJSON() });
  } catch (err) { next(err); }
});
router.get('/me', protect, (req, res) => res.json({ user: req.user.toSafeJSON() }));
router.patch('/me', protect, async (req, res, next) => {
  try {
    const allowed = ['name', 'phone', 'department', 'stop', 'routeId'];
    if(!req.user.roll)allowed.push('roll');
    allowed.forEach(k => { if (req.body[k] !== undefined) req.user[k] = req.body[k]; });
    if(req.user.role==='student' && !await validStudent(req.user))return res.status(400).json({message:'Check your contact details and select a stop on this route.'});
    await req.user.save();
    res.json({ user: req.user.toSafeJSON() });
  } catch (err) { next(err); }
});
router.delete('/me', protect, async (req, res, next) => {
  try { await req.user.deleteOne(); res.json({ message: 'Account deleted.' }); }
  catch (err) { next(err); }
});
router.post('/logout', (_req, res) => res.status(200).json({ message: 'Signed out.' }));
module.exports = router;
