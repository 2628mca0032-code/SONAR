require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
(async () => {
  try {
    if (!process.env.MONGODB_URI || !process.env.ADMIN_PASSWORD) throw new Error('Set MONGODB_URI and ADMIN_PASSWORD in .env first.');
    await mongoose.connect(process.env.MONGODB_URI);
    const email = (process.env.ADMIN_EMAIL || 'admin@sonar.local').toLowerCase();
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await User.findOneAndUpdate({ email }, { name: process.env.ADMIN_NAME || 'SONAR Administrator', email, passwordHash, role: 'admin' }, { upsert: true, new: true, setDefaultsOnInsert: true });
    console.log(`Admin account ready: ${email}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
})();
