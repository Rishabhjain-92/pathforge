// Role requirements database
const roleRequirements = {
  "Software Engineer": {
    skills: ["DSA", "System Design", "JavaScript", "React", "Node.js", "MongoDB", "Git", "REST APIs", "Docker", "AWS"],
    description: "Full-stack software engineer at top tech companies"
  },
  "Frontend Developer": {
    skills: ["React", "JavaScript", "TypeScript", "CSS", "HTML", "Tailwind CSS", "Redux", "Next.js", "Git", "Figma"],
    description: "Frontend specialist focused on UI/UX"
  },
  "Backend Developer": {
    skills: ["Node.js", "Express.js", "MongoDB", "PostgreSQL", "REST APIs", "Docker", "AWS", "Redis", "System Design", "Git"],
    description: "Backend specialist focused on APIs and databases"
  },
  "Full Stack Developer": {
    skills: ["React", "Node.js", "MongoDB", "JavaScript", "TypeScript", "REST APIs", "Git", "Docker", "AWS", "System Design"],
    description: "End-to-end web application developer"
  },
  "Data Scientist": {
    skills: ["Python", "Machine Learning", "Deep Learning", "Pandas", "NumPy", "scikit-learn", "TensorFlow", "SQL", "Statistics", "Data Visualization"],
    description: "Data science and machine learning specialist"
  },
  "ML Engineer": {
    skills: ["Python", "Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "MLOps", "Docker", "AWS", "SQL", "FastAPI"],
    description: "Machine learning model development and deployment"
  },
  "DevOps Engineer": {
    skills: ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux", "Git", "Terraform", "Ansible", "Monitoring", "Shell Scripting"],
    description: "Infrastructure and deployment automation"
  },
  "Android Developer": {
    skills: ["Kotlin", "Java", "Android SDK", "Jetpack Compose", "REST APIs", "Firebase", "Git", "MVVM", "Room Database", "Coroutines"],
    description: "Native Android application development"
  },
  "Cloud Engineer": {
    skills: ["AWS", "Azure", "GCP", "Docker", "Kubernetes", "Terraform", "Linux", "Networking", "Security", "CI/CD"],
    description: "Cloud infrastructure and services specialist"
  },
};

// Company specific additional requirements
const companyBonus = {
  "Google": ["System Design", "DSA", "Distributed Systems", "Scalability"],
  "Microsoft": ["DSA", "System Design", "Azure", "C#"],
  "Amazon": ["DSA", "System Design", "AWS", "Leadership Principles"],
  "Meta": ["DSA", "System Design", "React", "GraphQL"],
  "Apple": ["DSA", "System Design", "Swift", "Objective-C"],
  "Flipkart": ["DSA", "System Design", "Java", "Microservices"],
  "Swiggy": ["DSA", "Node.js", "System Design", "Microservices"],
  "Zomato": ["DSA", "React", "Node.js", "System Design"],
  "Razorpay": ["DSA", "Node.js", "Security", "Payments"],
  "CRED": ["DSA", "Kotlin", "System Design", "Android"],
};

function roleGap(skills, role, company) {
  const key = Object.keys(roleRequirements).find(name => name.toLowerCase() === role?.trim().toLowerCase());
  if (!key) return null;
  const companyKey = Object.keys(companyBonus).find(name => name.toLowerCase() === company?.trim().toLowerCase());
  return compareProfile(skills, key, companyKey);
}

function compareProfile(skills, role, company) {
  // The existing Skill Gap page uses Software Engineer when a role has no template.
  const key = Object.hasOwn(roleRequirements, role) ? role : "Software Engineer";
  const companyKey = Object.hasOwn(companyBonus, company) ? company : undefined;
  const required = [...new Set([...roleRequirements[key].skills, ...(companyBonus[companyKey] || [])])];
  const profile = new Set(skills.map(skill => skill.toLowerCase()));
  const matched = required.filter(skill => profile.has(skill.toLowerCase()));
  return { required, matched, missing: required.filter(skill => !matched.includes(skill)), description: roleRequirements[key].description };
}

module.exports = { roleGap, compareProfile };
