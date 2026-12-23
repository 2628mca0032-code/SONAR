const router = require('express').Router();
const Bus=require('../models/Bus');
const User=require('../models/User');
const Route = require('../models/Route');
const { protect, adminOnly } = require('../middleware/auth');
router.get('/', async (_req, res, next) => { try { res.json({ routes: await Route.find().sort({ routeId: 1 }) }); } catch (e) { next(e); } });
router.post('/', protect, adminOnly, async (req, res, next) => { try { const route = await Route.create(req.body); res.status(201).json({ route }); } catch (e) { next(e); } });
router.patch('/:id', protect, adminOnly, async (req, res, next) => { try { const route = await Route.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true }); if (!route) return res.status(404).json({ message: 'Route not found.' }); res.json({ route }); } catch (e) { next(e); } });
router.delete('/:id', protect, adminOnly, async (req, res, next) => { try {
    const route=await Route.findById(req.params.id);
    if(!route)return res.status(404).json({message:'Route not found.'});
    if(await Bus.exists({routeId:route.routeId})||await User.exists({routeId:route.routeId,role:'student'}))
      return res.status(409).json({message:'Move buses and students to another route first.'});
    await route.deleteOne();
    res.json({ message: 'Route deleted.' }); } catch (e) { next(e); } });
module.exports = router;
