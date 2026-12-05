const User = require("../models/User");

const { compareProfile } = require("../services/roleGap");

const calculateReadinessScore = (userSkills, targetRole, targetCompany) => {
  const { matched, required } = compareProfile(userSkills, targetRole, targetCompany);
  return Math.round((matched.length / required.length) * 100);
};

const getSkillGap = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    const userSkills = user.skills || [];
    const targetRole = user.targetRole || "Software Engineer";
    const targetCompany = user.targetCompany || "";

    const { required: requiredSkills, matched: matchedSkills, missing: missingSkills, description } =
      compareProfile(userSkills, targetRole, targetCompany);
    const readinessScore = Math.round((matchedSkills.length / requiredSkills.length) * 100);

    // Update readiness score in DB
    await User.findByIdAndUpdate(req.user.id, { readinessScore });

    res.status(200).json({
      success: true,
      data: {
        targetRole,
        targetCompany,
        userSkills,
        requiredSkills,
        matchedSkills,
        missingSkills,
        readinessScore,
        totalRequired: requiredSkills.length,
        totalMatched: matchedSkills.length,
        roleDescription: description,
      }
    });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = { getSkillGap, calculateReadinessScore };