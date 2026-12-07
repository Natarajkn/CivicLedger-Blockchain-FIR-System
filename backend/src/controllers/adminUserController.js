const adminUserService = require("../services/adminUserService");

async function listUsersHandler(req, res, next) {
  try {
    const users = await adminUserService.getAllUsers(req.query);
    return res.status(200).json({
      success: true,
      data: { users },
    });
  } catch (error) {
    return next(error);
  }
}

async function updateUserStatusHandler(req, res, next) {
  try {
    const user = await adminUserService.setUserActiveStatus(
      req.user.id,
      req.params.userId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    return next(error);
  }
}

async function getStatsHandler(_req, res, next) {
  try {
    const stats = await adminUserService.getSystemStats();
    return res.status(200).json({
      success: true,
      data: { stats },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listUsersHandler,
  updateUserStatusHandler,
  getStatsHandler,
};
