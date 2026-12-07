const express = require("express");
const {
  createOfficerHandler,
  listOfficersHandler,
  getOfficerHandler,
  authorizeOfficerHandler,
  revokeOfficerHandler,
} = require("../controllers/adminOfficerController");
const {
  listUsersHandler,
  updateUserStatusHandler,
  getStatsHandler,
} = require("../controllers/adminUserController");
const { authenticate, authorizeRoles } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate, authorizeRoles("ADMIN"));

router.post("/officers", createOfficerHandler);
router.get("/officers", listOfficersHandler);
router.get("/officers/:officerId", getOfficerHandler);
router.patch("/officers/:officerId/authorize", authorizeOfficerHandler);
router.patch("/officers/:officerId/revoke", revokeOfficerHandler);

router.get("/users", listUsersHandler);
router.patch("/users/:userId/status", updateUserStatusHandler);
router.get("/stats", getStatsHandler);

module.exports = router;
