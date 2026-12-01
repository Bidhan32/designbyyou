const express = require('express');
const router = express.Router();
const designerProfileCtrl = require('../controllers/designerProfileController');
const { protect, authorize } = require('../middlewares/authMiddleware');
const { uploadPreview } = require('../middlewares/upload'); // Pipes new avatars to Cloudinary

// 🚀 ADDED: Set up memory storage specifically for the AI Forge
// We need the image in memory (as a buffer) so we can convert it to Base64 for Replicate
const { generationUpload } = require("../middlewares/generationUpload");
const avatarImage = generationUpload({files:1,fields:4,parts:6},"single","image");

// Global Route Guardrails - Must be authenticated and verified as a designer
router.use(protect);
router.use(authorize('designer'));

// Mapped Processing Paths
router.get('/my-studio', designerProfileCtrl.getMyProfile);
router.get('/dashboard/analytics', designerProfileCtrl.getDashboardMetrics);
router.put('/update-studio', uploadPreview.single('avatar'), designerProfileCtrl.updateProfile);

// 🚀 FIXED: Changed profileController to designerProfileCtrl and used memoryUpload
router.post('/avatar/generate', avatarImage, designerProfileCtrl.generateProAvatar);

module.exports = router;