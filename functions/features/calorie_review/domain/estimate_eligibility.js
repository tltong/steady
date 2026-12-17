const beforePlanRevision = "before-plan";

function memberEstimateAllowed(diet, { day, planRevision }) {
  if (planRevision === beforePlanRevision) return !diet || day < diet.start;
  return Boolean(diet && diet.revision === planRevision && day >= diet.start);
}

module.exports = { memberEstimateAllowed };
