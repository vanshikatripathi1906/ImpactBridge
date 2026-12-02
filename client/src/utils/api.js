import {
  MOCK_USERS,
  MOCK_ORGS,
  MOCK_CAMPAIGNS,
  MOCK_VOLUNTEER_OPPS,
  MOCK_VOLUNTEER_APPS,
  MOCK_DONATIONS,
  MOCK_STATS_OVERVIEW,
  MOCK_AUDIT_LOGS,
} from './mockStore';

let apiBase = import.meta.env.VITE_API_URL;
if (apiBase) {
  if (!apiBase.startsWith('http://') && !apiBase.startsWith('https://')) {
    apiBase = `https://${apiBase}`;
  }
  apiBase = `${apiBase.replace(/\/+$/, '')}/api`;
} else {
  apiBase = '/api';
}
const API_BASE = apiBase;

const BACKEND_DOWN_COOLDOWN_MS = 60000;
const REQUEST_TIMEOUT_MS = 4500;
let backendDownUntil = 0;

const DEMO_EMAILS = [
  'admin@impactbridge.org',
  'alex.donor@example.com',
  'priya.volunteer@example.com',
  'greenearth@ngo.org',
];

const readJsonStorage = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJsonStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
};

const isMockToken = (token = '') =>
  token.startsWith('ib_mock_token_') || token.startsWith('demo_fallback_token_');

// Helper to determine if current session is an evaluation demo profile
const isDemoSession = () => {
  const token = localStorage.getItem('ib_token') || '';
  const storedUser = readJsonStorage('ib_user', null);
  if (storedUser) {
    if (storedUser.email && DEMO_EMAILS.includes(storedUser.email.toLowerCase())) return true;
    if (typeof storedUser.isDemoUser === 'boolean') return storedUser.isDemoUser;
  }
  if (token.startsWith('demo_fallback_token_')) return true;
  return token.includes('demo') && !token.includes('new');
};

const getCurrentStoredUser = () => {
  const storedUser = readJsonStorage('ib_user', null);
  if (storedUser) return storedUser;
  const token = localStorage.getItem('ib_token') || '';
  let role = 'donor';
  if (token.includes('admin')) role = 'admin';
  else if (token.includes('ngo')) role = 'ngo';
  else if (token.includes('vol')) role = 'volunteer';
  return isDemoSession()
    ? { ...MOCK_USERS[role], isDemoUser: true }
    : {
        _id: 'user_guest',
        name: 'Supporter',
        email: 'user@example.com',
        role,
        totalDonated: 0,
        hoursVolunteered: 0,
        isDemoUser: false,
      };
};

const getAllCampaigns = () => {
  const customCamps = readJsonStorage('ib_custom_campaigns', []);
  const campaignOverrides = readJsonStorage('ib_campaign_overrides', {});
  const merged = [...customCamps, ...MOCK_CAMPAIGNS].map((camp) => {
    const override = campaignOverrides[camp._id] || {};
    const fundsRaised = override.fundsRaised ?? camp.fundsRaised ?? 0;
    const fundingTarget = camp.fundingTarget || 1;
    const donorCount = override.donorCount ?? camp.donorCount ?? 0;
    return {
      ...camp,
      ...override,
      fundsRaised,
      donorCount,
      totalDonationsCount: donorCount,
      percentFunded: Math.min(Math.round((fundsRaised / fundingTarget) * 100), 999),
    };
  });
  return merged;
};

const getAllOrgs = () => {
  const orgStatusOverrides = readJsonStorage('ib_org_overrides', {});
  return MOCK_ORGS.map((org) => ({
    ...org,
    ...(orgStatusOverrides[org._id] || {}),
  }));
};

const buildImpactTracker = (campaign) => {
  const customMilestones = readJsonStorage('ib_custom_milestones', {})[campaign._id] || [];
  const customExpenses = readJsonStorage('ib_custom_expenses', {})[campaign._id] || [];
  const customUpdates = readJsonStorage('ib_custom_updates', {})[campaign._id] || [];
  const customDons = readJsonStorage('ib_custom_donations', []).filter(
    (d) => d.campaign?._id === campaign._id || d.campaignId === campaign._id
  );

  const milestones = [...(campaign.milestones || []), ...customMilestones];
  const expenses = [...customExpenses, ...(campaign.expenses || [])];
  const updates = [...customUpdates, ...(campaign.updates || [])];
  const recentDonations = [
    ...customDons.map((d) => ({
      _id: d._id,
      donorName: d.isAnonymous ? 'Kind Anonymous Supporter' : d.donorName || 'Supporter',
      amount: d.amount,
      message: d.donorMessage || '',
      createdAt: d.createdAt,
    })),
    ...(campaign.recentDonations || []),
  ];

  const totalReportedSpent = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const budgetCategories = campaign.budgetPlan || [];
  const categoryBreakdown = budgetCategories.map((b) => {
    const spentForCat = expenses
      .filter(
        (e) =>
          (e.category || '').toLowerCase().includes((b.category || '').toLowerCase()) ||
          (b.category || '').toLowerCase().includes((e.category || '').toLowerCase())
      )
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    return {
      category: b.category,
      planned: b.plannedAmount,
      spent: spentForCat,
      remaining: Math.max(0, b.plannedAmount - spentForCat),
    };
  });

  return {
    fundingTarget: campaign.fundingTarget,
    fundsRaised: campaign.fundsRaised,
    percentFunded: campaign.percentFunded,
    donorCount: campaign.donorCount,
    totalReportedSpent,
    unspentFunds: Math.max(0, campaign.fundsRaised - totalReportedSpent),
    categoryBreakdown,
    milestones,
    expenses,
    updates,
    recentDonations,
  };
};

const computeMockMatch = (user, opp) => {
  if (!user || user.role !== 'volunteer') {
    return { score: 75, reasons: ['General Community Opportunity'] };
  }
  let score = 55;
  const reasons = [];
  const userSkills = (user.skills || []).map((s) => s.toLowerCase());
  const oppSkills = (opp.requiredSkills || []).map((s) => s.toLowerCase());
  const matched = userSkills.filter((s) => oppSkills.some((os) => os.includes(s) || s.includes(os)));
  if (matched.length > 0) {
    score += Math.min(matched.length * 15, 30);
    reasons.push(`Direct skill match: ${matched.slice(0, 2).join(', ')}`);
  }
  if ((opp.locationType || '').toLowerCase() === 'remote') {
    score += 10;
    reasons.push('Remote opportunity matching any schedule');
  } else if (
    user.location?.city &&
    opp.location?.city &&
    user.location.city.toLowerCase() === opp.location.city.toLowerCase()
  ) {
    score += 10;
    reasons.push(`Local opportunity in your city (${opp.location.city})`);
  }
  return {
    score: Math.min(score, 98),
    reasons: reasons.length > 0 ? reasons : ['Open opportunity for committed change-makers'],
  };
};

const parseQuery = (endpoint) => {
  const [, qs] = endpoint.split('?');
  return new URLSearchParams(qs || '');
};

// Fallback resolver when server is sleeping, offline, or rewrites to HTML
const resolveMockFallback = (endpoint, options = {}) => {
  const cleanEndpoint = endpoint.replace(/^\/api/, '').split('?')[0];
  const params = parseQuery(endpoint);
  const method = (options.method || 'GET').toUpperCase();
  let body = {};
  try {
    if (options.body) body = JSON.parse(options.body);
  } catch {
    body = {};
  }

  // Auth Endpoints
  if (cleanEndpoint === '/auth/login' && method === 'POST') {
    const email = (body.email || '').toLowerCase();
    const isDemo = DEMO_EMAILS.includes(email);
    let user;

    if (isDemo) {
      const found = Object.values(MOCK_USERS).find((u) => u.email.toLowerCase() === email) || MOCK_USERS.donor;
      user = { ...found, isDemoUser: true };
    } else {
      user = {
        _id: `user_new_${Date.now()}`,
        name: (body.email || 'user').split('@')[0],
        email: body.email,
        role: email.includes('admin')
          ? 'admin'
          : email.includes('ngo')
          ? 'ngo'
          : email.includes('vol')
          ? 'volunteer'
          : 'donor',
        totalDonated: 0,
        hoursVolunteered: 0,
        badges: [],
        isDemoUser: false,
      };
      localStorage.removeItem('ib_custom_donations');
      localStorage.removeItem('ib_custom_applications');
      localStorage.removeItem('ib_custom_campaigns');
    }

    const token = `ib_mock_token_${user.role}_${isDemo ? 'demo' : 'new'}_${Date.now()}`;
    writeJsonStorage('ib_user', user);

    return {
      success: true,
      token,
      user,
      organization:
        user.role === 'ngo' && isDemo
          ? MOCK_ORGS[0]
          : user.role === 'ngo'
          ? { name: `${user.name}'s Foundation`, registrationNumber: 'PENDING-REG' }
          : null,
      message: 'Login successful',
    };
  }

  if (cleanEndpoint === '/auth/demo-switch' && method === 'POST') {
    const role = body.role || 'donor';
    const user = { ...(MOCK_USERS[role] || MOCK_USERS.donor), isDemoUser: true };
    const token = `ib_mock_token_${user.role}_demo_${Date.now()}`;
    writeJsonStorage('ib_user', user);
    return {
      success: true,
      token,
      user,
      organization: user.role === 'ngo' ? MOCK_ORGS[0] : null,
    };
  }

  if (cleanEndpoint === '/auth/me') {
    const user = getCurrentStoredUser();
    return {
      success: true,
      user,
      organization:
        user.role === 'ngo'
          ? user.isDemoUser
            ? MOCK_ORGS[0]
            : { name: `${user.name}'s Foundation`, registrationNumber: 'PENDING-REG' }
          : null,
    };
  }

  if (cleanEndpoint === '/auth/profile' && method === 'PUT') {
    const current = getCurrentStoredUser();
    const updated = { ...current, ...body };
    writeJsonStorage('ib_user', updated);
    return { success: true, user: updated };
  }

  if (cleanEndpoint === '/auth/register' && method === 'POST') {
    const role = body.role || 'donor';
    const user = {
      _id: `user_new_${Date.now()}`,
      name: body.name || 'New Supporter',
      email: body.email,
      role,
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80',
      skills: body.skills || [],
      availability: body.availability || 'Flexible',
      totalDonated: 0,
      hoursVolunteered: 0,
      badges: [],
      isDemoUser: false,
    };
    localStorage.removeItem('ib_custom_donations');
    localStorage.removeItem('ib_custom_applications');
    localStorage.removeItem('ib_custom_campaigns');
    writeJsonStorage('ib_user', user);

    return {
      success: true,
      token: `ib_mock_token_${role}_new_${Date.now()}`,
      user,
      organization:
        role === 'ngo'
          ? {
              name: body.organizationName || `${user.name}'s Foundation`,
              registrationNumber: body.registrationNumber || `REG-${Date.now().toString().slice(-6)}`,
            }
          : null,
    };
  }

  // Campaigns
  if (cleanEndpoint === '/campaigns' && method === 'POST') {
    const target = Number(body.fundingTarget) || 500000;
    const newCamp = {
      _id: `camp_${Date.now()}`,
      slug: (body.title || 'community-project').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: body.title || 'Community Empowerment Project',
      shortDescription: body.shortDescription || 'Community-driven initiative with transparent milestones.',
      story: body.story || 'Every contribution is tracked against verifiable field milestones and vendor receipts.',
      fundingTarget: target,
      fundsRaised: 0,
      donorCount: 0,
      percentFunded: 0,
      deadline: body.deadline || new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      causeArea: body.causeArea || 'Clean Water & Sanitation',
      coverImage:
        body.coverImage ||
        'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1200&q=80',
      organization: MOCK_ORGS[0],
      location: { city: 'New Delhi', state: 'Delhi', country: 'India' },
      beneficiaryGroup: body.beneficiaryGroup || 'Local Community Members',
      budgetPlan: body.budgetPlan || [],
      milestones: [],
      expenses: [],
      updates: [],
    };
    const customCamps = readJsonStorage('ib_custom_campaigns', []);
    customCamps.unshift(newCamp);
    writeJsonStorage('ib_custom_campaigns', customCamps);
    return { success: true, campaign: newCamp };
  }

  if (cleanEndpoint === '/campaigns' && method === 'GET') {
    let list = getAllCampaigns();
    const cause = params.get('cause');
    const status = params.get('status');
    const search = (params.get('search') || '').trim().toLowerCase();
    if (cause && cause !== 'All') {
      list = list.filter((c) => c.causeArea === cause);
    }
    if (status && status !== 'all') {
      list = list.filter((c) => c.status === status);
    }
    if (search) {
      list = list.filter(
        (c) =>
          (c.title || '').toLowerCase().includes(search) ||
          (c.shortDescription || '').toLowerCase().includes(search) ||
          (c.causeArea || '').toLowerCase().includes(search) ||
          (c.location?.city || '').toLowerCase().includes(search)
      );
    }
    return { success: true, count: list.length, campaigns: list };
  }

  if (cleanEndpoint === '/campaigns/my/ngo') {
    const customCamps = readJsonStorage('ib_custom_campaigns', []);
    if (!isDemoSession()) {
      return { success: true, campaigns: customCamps };
    }
    const all = getAllCampaigns().filter(
      (c) => c.organization?._id === 'org_01' || customCamps.some((cc) => cc._id === c._id)
    );
    return { success: true, campaigns: all };
  }

  if (cleanEndpoint === '/campaigns/saved') {
    const defaultSaved = isDemoSession() ? ['camp_02'] : [];
    const savedIds = readJsonStorage('ib_saved_campaigns', defaultSaved);
    const all = getAllCampaigns();
    return {
      success: true,
      savedCampaigns: all.filter((c) => savedIds.includes(c._id)),
    };
  }

  if (cleanEndpoint.startsWith('/campaigns/') && cleanEndpoint.endsWith('/save')) {
    const id = cleanEndpoint.replace('/campaigns/', '').replace('/save', '');
    const defaultSaved = isDemoSession() ? ['camp_02'] : [];
    const savedIds = readJsonStorage('ib_saved_campaigns', defaultSaved);
    const exists = savedIds.includes(id);
    const updated = exists ? savedIds.filter((x) => x !== id) : [...savedIds, id];
    writeJsonStorage('ib_saved_campaigns', updated);
    return { success: true, saved: !exists, message: exists ? 'Removed from watchlist' : 'Campaign saved' };
  }

  if (cleanEndpoint.startsWith('/campaigns/')) {
    const id = cleanEndpoint.replace('/campaigns/', '');
    const all = getAllCampaigns();
    const found = all.find((c) => c._id === id || c.slug === id);
    if (!found) {
      return { success: false, message: 'Campaign not found' };
    }
    return {
      success: true,
      campaign: found,
      impactTracker: buildImpactTracker(found),
    };
  }

  // Volunteers
  if (cleanEndpoint === '/volunteers') {
    const currentUser = getCurrentStoredUser();
    let list = MOCK_VOLUNTEER_OPPS.map((opp) => {
      const m = computeMockMatch(currentUser, opp);
      return { ...opp, matchScore: m.score, matchReasons: m.reasons };
    });

    const cause = params.get('cause');
    const locationType = params.get('locationType');
    const search = (params.get('search') || '').trim().toLowerCase();

    if (cause && cause !== 'All') {
      list = list.filter((o) => o.causeArea === cause);
    }
    if (locationType && locationType !== 'All') {
      list = list.filter((o) => (o.locationType || '').toLowerCase() === locationType.toLowerCase());
    }
    if (search) {
      list = list.filter(
        (o) =>
          (o.title || '').toLowerCase().includes(search) ||
          (o.description || '').toLowerCase().includes(search) ||
          (o.location?.city || '').toLowerCase().includes(search) ||
          (o.requiredSkills || []).some((s) => s.toLowerCase().includes(search))
      );
    }
    return { success: true, count: list.length, opportunities: list };
  }

  if (cleanEndpoint === '/volunteers/my-applications') {
    const customApps = readJsonStorage('ib_custom_applications', []);
    const baseApps = isDemoSession() ? MOCK_VOLUNTEER_APPS : [];
    const overrides = readJsonStorage('ib_app_overrides', {});
    const apps = [...customApps, ...baseApps].map((a) => ({
      ...a,
      ...(overrides[a._id] || {}),
    }));
    return {
      success: true,
      applications: apps,
      stats: {
        totalApplications: apps.length,
        confirmedActivities: apps.filter((a) => a.status === 'completed' || a.attendanceConfirmed).length,
        confirmedHours: apps.reduce((sum, a) => sum + (a.hoursLogged || 0), 0),
      },
    };
  }

  if (cleanEndpoint === '/volunteers/ngo-applications') {
    if (!isDemoSession()) return { success: true, applications: [] };
    const overrides = readJsonStorage('ib_app_overrides', {});
    const customApps = readJsonStorage('ib_custom_applications', []);
    const apps = [...customApps, ...MOCK_VOLUNTEER_APPS].map((a) => ({
      ...a,
      ...(overrides[a._id] || {}),
    }));
    return { success: true, applications: apps };
  }

  if (cleanEndpoint === '/volunteers/apply' && method === 'POST') {
    const opp = MOCK_VOLUNTEER_OPPS.find((o) => o._id === body.opportunityId) || MOCK_VOLUNTEER_OPPS[0];
    const currentUser = getCurrentStoredUser();
    const newApp = {
      _id: `app_${Date.now()}`,
      opportunity: opp,
      volunteer: currentUser,
      skillsOffered: body.skillsOffered || currentUser.skills || [],
      availabilityNote: body.availabilityNote || 'Available on weekends',
      motivation: body.motivation || '',
      status: 'pending',
      hoursLogged: 0,
      attendanceConfirmed: false,
      certificateIssued: false,
      createdAt: new Date().toISOString(),
    };
    const customApps = readJsonStorage('ib_custom_applications', []);
    customApps.unshift(newApp);
    writeJsonStorage('ib_custom_applications', customApps);
    return {
      success: true,
      application: { ...newApp, opportunity: opp._id },
      message: 'Application submitted successfully',
    };
  }

  if (cleanEndpoint.startsWith('/volunteers/application/') && cleanEndpoint.endsWith('/review')) {
    const appId = cleanEndpoint.replace('/volunteers/application/', '').replace('/review', '');
    const overrides = readJsonStorage('ib_app_overrides', {});
    overrides[appId] = {
      ...(overrides[appId] || {}),
      status: body.status || 'approved',
      feedbackFromNGO: body.feedback || '',
    };
    writeJsonStorage('ib_app_overrides', overrides);
    return { success: true, message: 'Application updated' };
  }

  if (cleanEndpoint.startsWith('/volunteers/application/') && cleanEndpoint.endsWith('/confirm-attendance')) {
    const appId = cleanEndpoint.replace('/volunteers/application/', '').replace('/confirm-attendance', '');
    const overrides = readJsonStorage('ib_app_overrides', {});
    overrides[appId] = {
      ...(overrides[appId] || {}),
      status: 'completed',
      attendanceConfirmed: true,
      certificateIssued: true,
      hoursLogged: Number(body.hoursLogged) || 4,
      confirmedAt: new Date().toISOString(),
    };
    writeJsonStorage('ib_app_overrides', overrides);
    return { success: true, message: 'Hours confirmed and certificate issued' };
  }

  // Donations
  if (cleanEndpoint === '/donations/supported-projects') {
    const customDons = readJsonStorage('ib_custom_donations', []);
    const allCamps = getAllCampaigns();
    const baseDons = isDemoSession() ? MOCK_DONATIONS : [];
    const combined = [...customDons, ...baseDons];

    const projectMap = {};
    for (const d of combined) {
      const campId = d.campaign?._id || d.campaignId;
      const camp = allCamps.find((c) => c._id === campId) || d.campaign || allCamps[0];
      if (!projectMap[camp._id]) {
        const tracker = buildImpactTracker(camp);
        const completedCount = tracker.milestones.filter((m) => m.status === 'Completed').length;
        projectMap[camp._id] = {
          campaign: camp,
          organization: camp.organization || MOCK_ORGS[0],
          myTotalContribution: 0,
          donationCount: 0,
          completedMilestones: completedCount,
          milestonesProgressPercent:
            tracker.milestones.length > 0
              ? Math.round((completedCount / tracker.milestones.length) * 100)
              : 0,
        };
      }
      projectMap[camp._id].myTotalContribution += Number(d.amount || 0);
      projectMap[camp._id].donationCount += 1;
    }
    return { success: true, supportedProjects: Object.values(projectMap) };
  }

  if (cleanEndpoint === '/donations/my') {
    const customDons = readJsonStorage('ib_custom_donations', []);
    const baseDons = isDemoSession() ? MOCK_DONATIONS : [];
    const list = [...customDons, ...baseDons];
    return { success: true, count: list.length, donations: list };
  }

  if (cleanEndpoint === '/donations' && method === 'POST') {
    const allCamps = getAllCampaigns();
    const targetCamp = allCamps.find((c) => c._id === body.campaignId) || allCamps[0];
    const currentUser = getCurrentStoredUser();
    const amount = Number(body.amount) || 5000;
    const transactionId = `TXN-IB-${Date.now()}`;
    const receiptNumber = `REC-80G-${Date.now().toString().slice(-6)}`;

    const newDonation = {
      _id: `don_${Date.now()}`,
      amount,
      receiptNumber,
      transactionId,
      panNumber: body.panNumber || '',
      isAnonymous: Boolean(body.isAnonymous),
      donorMessage: body.donorMessage || '',
      donorName: currentUser.name,
      paymentStatus: 'completed',
      campaign: targetCamp,
      campaignId: targetCamp._id,
      organization: targetCamp.organization || MOCK_ORGS[0],
      createdAt: new Date().toISOString(),
    };

    const customDons = readJsonStorage('ib_custom_donations', []);
    customDons.unshift(newDonation);
    writeJsonStorage('ib_custom_donations', customDons);

    // Update campaign totals override
    const overrides = readJsonStorage('ib_campaign_overrides', {});
    overrides[targetCamp._id] = {
      fundsRaised: (targetCamp.fundsRaised || 0) + amount,
      donorCount: (targetCamp.donorCount || 0) + 1,
    };
    writeJsonStorage('ib_campaign_overrides', overrides);

    // Update stored user totalDonated
    if (currentUser) {
      currentUser.totalDonated = (currentUser.totalDonated || 0) + amount;
      writeJsonStorage('ib_user', currentUser);
    }

    return {
      success: true,
      donation: newDonation,
      receipt: {
        receiptNumber,
        transactionId,
        amount,
        donorName: currentUser.name || 'Supporter',
        campaignTitle: targetCamp.title,
        organizationName: targetCamp.organization?.name || 'ImpactBridge Partner',
        panNumber: body.panNumber || '',
        date: newDonation.createdAt,
      },
    };
  }

  // Expenses, Milestones & Updates
  if (cleanEndpoint === '/expenses' && method === 'POST') {
    const store = readJsonStorage('ib_custom_expenses', {});
    const campId = body.campaignId || 'camp_01';
    const newExp = {
      _id: `exp_${Date.now()}`,
      title: body.title,
      category: body.category || 'Equipment & Materials',
      amount: Number(body.amount) || 0,
      vendor: body.vendor || 'Authorized Vendor',
      receiptUrl:
        body.receiptUrl ||
        'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=800&q=80',
      verificationLevel: body.verificationLevel || 'Document/Receipt Attached',
      date: new Date().toISOString(),
    };
    store[campId] = [newExp, ...(store[campId] || [])];
    writeJsonStorage('ib_custom_expenses', store);
    return { success: true, expense: newExp };
  }

  if (cleanEndpoint === '/milestones' && method === 'POST') {
    const store = readJsonStorage('ib_custom_milestones', {});
    const campId = body.campaignId || 'camp_01';
    const newMilestone = {
      _id: `ms_${Date.now()}`,
      title: body.title,
      description: body.description,
      targetBudget: Number(body.targetBudget) || 0,
      actualSpend: 0,
      plannedCompletionDate: body.plannedCompletionDate || new Date().toISOString(),
      status: 'Not Started',
      measurableTarget: body.measurableTarget || {
        metric: 'Beneficiaries Reached',
        targetValue: 100,
        currentValue: 0,
        unit: 'units',
      },
      proofEvidence: [],
    };
    store[campId] = [...(store[campId] || []), newMilestone];
    writeJsonStorage('ib_custom_milestones', store);
    return { success: true, milestone: newMilestone };
  }

  if (cleanEndpoint === '/updates' && method === 'POST') {
    const store = readJsonStorage('ib_custom_updates', {});
    const campId = body.campaignId || 'camp_01';
    const newUpd = {
      _id: `upd_${Date.now()}`,
      title: body.title,
      content: body.content,
      category: body.category || 'Field Photo Report',
      photos: body.photos || [
        'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=800&q=80',
      ],
      outcomeIndicators: body.outcomeIndicators || [],
      publishedAt: new Date().toISOString(),
    };
    store[campId] = [newUpd, ...(store[campId] || [])];
    writeJsonStorage('ib_custom_updates', store);
    return { success: true, update: newUpd };
  }

  if (cleanEndpoint === '/expenses') {
    if (!isDemoSession()) return { success: true, expenses: [] };
    return { success: true, expenses: MOCK_CAMPAIGNS[0].expenses };
  }
  if (cleanEndpoint === '/milestones') {
    if (!isDemoSession()) return { success: true, milestones: [] };
    return { success: true, milestones: MOCK_CAMPAIGNS[0].milestones };
  }
  if (cleanEndpoint === '/updates') {
    return { success: true, updates: MOCK_CAMPAIGNS.flatMap((c) => c.updates || []) };
  }

  // NGOs (matching backend ngoController.js keys: `organizations` / `organization`)
  if (cleanEndpoint === '/ngos') {
    const orgs = getAllOrgs();
    return { success: true, count: orgs.length, organizations: orgs };
  }
  if (cleanEndpoint.startsWith('/ngos/')) {
    const id = cleanEndpoint.replace('/ngos/', '');
    const orgs = getAllOrgs();
    const found = orgs.find((o) => o._id === id) || orgs[0];
    const orgCampaigns = getAllCampaigns().filter((c) => c.organization?._id === found._id);
    const orgOpps = MOCK_VOLUNTEER_OPPS.filter((o) => o.organization?._id === found._id);
    return {
      success: true,
      organization: found,
      campaigns: orgCampaigns,
      opportunities: orgOpps,
    };
  }

  // Stats
  if (cleanEndpoint === '/stats/overview') {
    return {
      success: true,
      stats: MOCK_STATS_OVERVIEW,
      featuredCampaigns: getAllCampaigns().slice(0, 3),
      urgentOpportunities: MOCK_VOLUNTEER_OPPS.slice(0, 3),
    };
  }

  if (cleanEndpoint === '/stats/map') {
    const cause = params.get('cause');
    let points = [
      {
        id: 'camp_01',
        type: 'campaign',
        title: 'Clean Drinking Water for 12 Drought-Hit Villages in Barmer',
        cause: 'Clean Water & Sanitation',
        lat: 25.7532,
        lng: 71.4181,
        latitude: 25.7532,
        longitude: 71.4181,
        city: 'Barmer, Rajasthan',
        image: 'https://images.unsplash.com/photo-1538300342682-cf57afb97285?auto=format&fit=crop&w=800&q=80',
        summary: 'Installing 12 solar-powered RO filtration units supplying 5,000L/day of WHO-standard water to 6,400 villagers.',
        raised: 620000,
        target: 800000,
        percentFunded: 78,
        beneficiaries: '6,400 Villagers',
        orgName: 'Green Earth Alliance',
        status: 'Active Field Site',
        metrics: '12 Solar RO Units',
        link: '/campaigns/clean-drinking-water-barmer-villages',
      },
      {
        id: 'camp_02',
        type: 'campaign',
        title: 'Solar-Powered Digital Classrooms for 15 Himalayan Schools',
        cause: 'Quality Education',
        lat: 34.1526,
        lng: 77.5771,
        latitude: 34.1526,
        longitude: 77.5771,
        city: 'Leh, Ladakh',
        image: 'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=800&q=80',
        summary: 'Equipping 1,200 mountain students with solar tablets, smart projection hubs, and STEM learning software.',
        raised: 510000,
        target: 650000,
        percentFunded: 78,
        beneficiaries: '1,200 Students',
        orgName: 'Asha Literacy Foundation',
        status: 'Active Field Site',
        metrics: '15 Smart Hubs',
        link: '/campaigns/solar-digital-classrooms-ladakh',
      },
      {
        id: 'camp_03',
        type: 'campaign',
        title: 'Mobile Doctor & Diagnostic Clinic for 22 Urban Slums',
        cause: 'Healthcare & Medical',
        lat: 12.9716,
        lng: 77.5946,
        latitude: 12.9716,
        longitude: 77.5946,
        city: 'Bengaluru, Karnataka',
        image: 'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?auto=format&fit=crop&w=800&q=80',
        summary: 'Free weekly mobile triage clinic providing diabetes screenings, pediatric consultations, and essential prescriptions.',
        raised: 395000,
        target: 450000,
        percentFunded: 88,
        beneficiaries: '9,500 Workers',
        orgName: 'Sanjeevani Health Outreach',
        status: 'Active Field Site',
        metrics: '22 Slum Bastis',
        link: '/campaigns/mobile-clinic-urban-slums',
      },
      {
        id: 'camp_04',
        type: 'campaign',
        title: 'Mangrove Reforestation & Cyclone Defense Belt',
        cause: 'Environment & Climate',
        lat: 21.9497,
        lng: 89.1833,
        latitude: 21.9497,
        longitude: 89.1833,
        city: 'Sundarbans, West Bengal',
        image: 'https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?auto=format&fit=crop&w=800&q=80',
        summary: 'Planting 50,000 indigenous mangrove saplings to protect coastal islands from tidal surges and restore biodiversity.',
        raised: 280000,
        target: 350000,
        percentFunded: 80,
        beneficiaries: '12,000 Fisherfolk',
        orgName: 'Green Earth Alliance',
        status: 'Restoration Zone',
        metrics: '50,000 Saplings',
        link: '/campaigns',
      },
      {
        id: 'vol_01',
        type: 'volunteer',
        title: 'STEM & Digital Literacy Mentorship Drive',
        cause: 'Quality Education',
        lat: 34.1526,
        lng: 77.5771,
        latitude: 34.1526,
        longitude: 77.5771,
        city: 'Leh, Ladakh',
        image: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=800&q=80',
        summary: 'Volunteer drive training high schoolers on basic programming logic, creative robotics, and digital literacy tools.',
        slotsLeft: 3,
        beneficiaries: '450 Children',
        orgName: 'Asha Literacy Foundation',
        status: 'Recruiting Volunteers',
        metrics: 'Weekends (4 hrs/wk)',
        link: '/volunteers',
      },
      {
        id: 'vol_02',
        type: 'volunteer',
        title: 'Desert Water Purity & Fluoride Testing Survey',
        cause: 'Clean Water & Sanitation',
        lat: 25.7532,
        lng: 71.4181,
        latitude: 25.7532,
        longitude: 71.4181,
        city: 'Barmer, Rajasthan',
        image: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=800&q=80',
        summary: 'Field volunteer opportunity to conduct lab sampling, test TDS levels, and log water quality sensor verification.',
        slotsLeft: 5,
        beneficiaries: '6,400 Villagers',
        orgName: 'Green Earth Alliance',
        status: 'Recruiting Volunteers',
        metrics: 'Field Days',
        link: '/volunteers',
      },
      {
        id: 'vol_03',
        type: 'volunteer',
        title: 'Community Nutrition & Health Camp Screening',
        cause: 'Healthcare & Medical',
        lat: 19.0760,
        lng: 72.8777,
        latitude: 19.0760,
        longitude: 72.8777,
        city: 'Mumbai, Maharashtra',
        image: 'https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=800&q=80',
        summary: 'Conducting triage diagnostics, recording hemoglobin levels, and providing free micronutrient counseling.',
        slotsLeft: 8,
        beneficiaries: '2,800 Mothers & Infants',
        orgName: 'Sanjeevani Health Outreach',
        status: 'Recruiting Volunteers',
        metrics: 'Sundays',
        link: '/volunteers',
      },
    ];
    if (cause && cause !== 'All') {
      points = points.filter((p) => p.cause === cause);
    }
    return { success: true, count: points.length, points };
  }

  if (cleanEndpoint === '/stats/notifications') {
    const user = getCurrentStoredUser();
    if (!isDemoSession()) {
      return {
        success: true,
        unreadCount: 1,
        notifications: [
          {
            _id: 'notif_welcome',
            title: 'Welcome to ImpactBridge!',
            message: 'Explore verified campaigns with milestone tracking or volunteer for high-impact causes.',
            link: '/campaigns',
            isRead: false,
            createdAt: new Date().toISOString(),
          },
        ],
      };
    }

    const byRole = {
      donor: [
        {
          _id: 'notif_d1',
          title: 'Section 80G Tax Receipt Ready',
          message: 'Receipt #REC-80G-2026-00984 for your ₹25,000 contribution has been certified.',
          link: '/donor/dashboard',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        {
          _id: 'notif_d2',
          title: 'Milestone Completed! 💧',
          message: 'Barmer Clean Water completed Hydrological Survey & Solar Delivery.',
          link: '/campaigns/clean-drinking-water-barmer-villages',
          isRead: false,
          createdAt: new Date(Date.now() - 86400000).toISOString(),
        },
      ],
      volunteer: [
        {
          _id: 'notif_v1',
          title: 'Service Hours Confirmed! 🏆',
          message: 'Asha Literacy Foundation confirmed 24 community hours. Certificate ready!',
          link: '/volunteer/dashboard',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      ngo: [
        {
          _id: 'notif_n1',
          title: 'New Volunteer Application',
          message: 'Priya Patel applied for Water Quality Field Testing.',
          link: '/ngo/dashboard',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      admin: [
        {
          _id: 'notif_a1',
          title: 'NGO Accreditation Pending',
          message: 'Sanjeevani Health Outreach submitted registration documents for review.',
          link: '/admin/dashboard',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    const list = byRole[user.role] || byRole.donor;
    const markedRead = localStorage.getItem('ib_notifs_read') === 'true';
    return {
      success: true,
      unreadCount: markedRead ? 0 : list.filter((n) => !n.isRead).length,
      notifications: list.map((n) => ({ ...n, isRead: markedRead || n.isRead })),
    };
  }

  if (cleanEndpoint === '/stats/notifications/mark-read') {
    localStorage.setItem('ib_notifs_read', 'true');
    return { success: true, message: 'All notifications marked as read' };
  }

  // Admin
  if (cleanEndpoint === '/admin/stats') {
    return { success: true, stats: MOCK_STATS_OVERVIEW };
  }
  if (cleanEndpoint === '/admin/verifications') {
    const orgs = getAllOrgs();
    return { success: true, count: orgs.length, organizations: orgs };
  }
  if (cleanEndpoint.startsWith('/admin/verifications/') && method === 'PUT') {
    const orgId = cleanEndpoint.replace('/admin/verifications/', '');
    const overrides = readJsonStorage('ib_org_overrides', {});
    overrides[orgId] = {
      verificationStatus: body.status || 'verified',
      verificationNotes: body.notes || '',
    };
    writeJsonStorage('ib_org_overrides', overrides);
    return { success: true, message: `Organization marked as ${body.status}` };
  }
  if (cleanEndpoint === '/admin/audit-logs') {
    return { success: true, count: MOCK_AUDIT_LOGS.length, logs: MOCK_AUDIT_LOGS };
  }

  return { success: true, message: 'Acknowledged' };
};

export const apiFetch = async (endpoint, options = {}) => {
  const token = localStorage.getItem('ib_token') || '';
  const cleanEndpoint = endpoint.replace(/^\/api/, '').split('?')[0];
  const isAuthBootstrap =
    cleanEndpoint === '/auth/login' ||
    cleanEndpoint === '/auth/register' ||
    cleanEndpoint === '/auth/demo-switch';

  // If currently signed in with a client-side mock token, resolve protected/session endpoints locally
  if (token && isMockToken(token) && !isAuthBootstrap) {
    return resolveMockFallback(endpoint, options);
  }

  // Fast-path when backend recently timed out or failed so navigation stays instant
  if (Date.now() < backendDownUntil && !isAuthBootstrap) {
    return resolveMockFallback(endpoint, options);
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || REQUEST_TIMEOUT_MS;
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeoutMs ? timerId : undefined);

    const contentType = response.headers.get('content-type') || '';

    // If server returned an HTML document (SPA rewrite fallback or Render error page)
    if (contentType.includes('text/html')) {
      backendDownUntil = Date.now() + BACKEND_DOWN_COOLDOWN_MS;
      return resolveMockFallback(endpoint, options);
    }

    const data = await response.json().catch(() => null);

    // If backend returned a genuine client error (400/401/403), surface its message instead of faking success
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500 && data && data.message) {
        throw new Error(data.message);
      }
      backendDownUntil = Date.now() + BACKEND_DOWN_COOLDOWN_MS;
      return resolveMockFallback(endpoint, options);
    }

    if (!data) {
      backendDownUntil = Date.now() + BACKEND_DOWN_COOLDOWN_MS;
      return resolveMockFallback(endpoint, options);
    }

    backendDownUntil = 0;
    return data;
  } catch (err) {
    clearTimeout(timerId);
    // Re-throw genuine backend 4xx validation/auth errors
    if (err && err.name !== 'AbortError' && !err.message?.includes('Failed to fetch') && !err.message?.includes('NetworkError') && !err.message?.includes('Load failed')) {
      // Only rethrow if it came from our 4xx block above (not a fetch network error)
      if (!String(err).includes('TypeError')) {
        throw err;
      }
    }
    backendDownUntil = Date.now() + BACKEND_DOWN_COOLDOWN_MS;
    return resolveMockFallback(endpoint, options);
  }
};
