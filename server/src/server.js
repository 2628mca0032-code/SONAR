const setup=require('./mongoSetup');
require('dotenv').config({path:setup.envFile});
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const authRoutes = require('./routes/auth');
const busRoutes = require('./routes/buses');
const routeRoutes = require('./routes/routes');
const adminRoutes = require('./routes/admin');
const gpsRoutes = require('./routes/gps');
const app = express();
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: { directives: {
    connectSrc: ["'self'",'https://router.project-osrm.org'],
    imgSrc: ["'self'", 'data:', 'https://tile.openstreetmap.org'],
    upgradeInsecureRequests: process.env.NODE_ENV==='production'?[]:null
  } }
}));
app.use(cors({ origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : true }));
app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false }));
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'SONAR API', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));
app.use('/api/auth', authRoutes);
app.use('/api/buses', busRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/buses', gpsRoutes);
const root = path.resolve(__dirname, '../..');
app.use('/assets', express.static(path.join(root, 'assets')));
app.use('/js', express.static(path.join(root, 'js')));
app.get('/', (_req,res) => res.sendFile(path.join(root,'index.html')));
for (const file of ['index.html','portal.css','mode.js','admin.js','admin.css','admin.html','style.css']) {
  app.get('/'+file, (_req,res)=>res.sendFile(path.join(root,file)));
}
app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.code === 11000) return res.status(409).json({ message: 'A record with this value already exists.' });
  if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
  res.status(500).json({ message: 'Server error. Check the backend terminal.' });
});
const port = Number(process.env.PORT || 4000);
(async () => {
  try {
    const db=await setup.connectDatabase(mongoose);
    console.log('MongoDB connected successfully. Database: '+db);
    const {addInitialRoutes,firstAdmin}=require('./firstRun');
    const User=require('./models/User');
    if(process.env.SONAR_SETUP==='1'){
      const added=await addInitialRoutes({User,Route:require('./models/Route'),Bus:require('./models/Bus')});
      if(added)console.log('Four starting routes added. Use ADMIN.bat to assign your buses.');
    }
    if(process.env.SONAR_ADMIN==='1'){
      const {promptAdmin}=require('../../admin-setup.cjs');
      const created=await firstAdmin(User,promptAdmin,require('bcryptjs').hash);
      console.log(created?'Admin created. Sign in with the details you just chose.':'Use your existing MongoDB admin login.');
    }
    app.listen(port, () => {
      const url='http://localhost:'+port;
      console.log('SONAR server running at '+url);
      if(process.env.SONAR_OPEN==='1'&&process.platform==='win32')
        require('node:child_process').spawn('explorer.exe',[url+(process.env.SONAR_ADMIN==='1'?'/index.html#/login':'')],{detached:true,stdio:'ignore'}).unref();
    }).on('error',error=>{
      console.error(error.code==='EADDRINUSE'?'Port already in use. Stop the previous server and retry.':'Could not start the web server.');
      process.exit(1);
    });
  } catch (e) { console.error('Startup failed:',setup.safeMessage(e)); process.exit(1); }
})();
