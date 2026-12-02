import { Campaign, CreatorProfile, Project } from '../types/builders';

export const HERO_VISUAL_URL =
  '/src/assets/images/hero_builders_studio_1795093783440.jpg';
export const CAMPAIGN_L2_BANNER =
  '/src/assets/images/campaign_l2_protocol_1795093782698.jpg';
export const CAMPAIGN_ZK_BANNER =
  '/src/assets/images/campaign_zk_network_1795093782795.jpg';
export const CREATOR_ARIA_AVATAR =
  '/src/assets/images/creator_portrait_aria_1795093783194.jpg';
export const CREATOR_MARCUS_AVATAR =
  '/src/assets/images/creator_portrait_marcus_1795093783539.jpg';
export const CREATOR_SOREN_AVATAR =
  '/src/assets/images/creator_portrait_soren_1795168657979.jpg';
export const CREATOR_ELENA_AVATAR =
  '/src/assets/images/creator_portrait_elena_1795168658268.jpg';
export const CREATOR_NADIA_AVATAR =
  '/src/assets/images/creator_portrait_nadia_1795168658531.jpg';
export const CREATOR_KENJI_AVATAR =
  '/src/assets/images/creator_portrait_kenji_1795168659670.jpg';

export const SAMPLE_PROJECTS: Project[] = [
  {
    projectId: 'proj_aetheris_l2',
    name: 'Aetheris Rollup',
    website: 'https://aetheris.example.org',
    xUrl: 'https://x.com/aetherisl2',
    description:
      'High-throughput optimistic rollup built for institutional DeFi settlement and verifiable off-chain execution.',
    category: 'Layer 2 Infrastructure',
    status: 'active',
    createdBy: 'system_seed',
    createdAt: null,
    updatedAt: null,
  },
  {
    projectId: 'proj_verity_zk',
    name: 'Verity ZK',
    website: 'https://verityzk.example.org',
    xUrl: 'https://x.com/verityzk',
    description:
      'Modular zero-knowledge proving network enabling private identity attestations and cross-chain state proofs.',
    category: 'ZK Infrastructure',
    status: 'active',
    createdBy: 'system_seed',
    createdAt: null,
    updatedAt: null,
  },
];

export const SAMPLE_CAMPAIGNS: Campaign[] = [
  {
    campaignId: 'camp_aetheris_mainnet',
    projectId: 'proj_aetheris_l2',
    pinned: true,
    projectName: 'Aetheris Rollup',
    title: 'Aetheris Mainnet Liquidity & Bridge Deep-Dive',
    summary:
      'Educate technical DeFi users on Aetheris sub-second settlement, gas abstraction, and canonical bridge mechanics.',
    goals:
      'Drive qualified developer and DeFi liquidity awareness ahead of the v2 liquidity mining epoch through long-form X threads and technical walkthrough videos.',
    eligibility:
      'Approved BUILDERS creators with demonstrated DeFi, Layer-2, or protocol research experience.',
    requirements:
      '1 long-form X thread (8+ posts) with architecture diagrams OR 1 YouTube technical walkthrough (6+ minutes) tagging @aetherisl2.',
    bannerUrl: CAMPAIGN_L2_BANNER,
    rewardPool: 25000,
    currency: 'USDC',
    rewardTerms:
      'Base allocation of 600 USDC per approved deliverable plus performance tier bonuses based on verified impressions and technical depth.',
    rewardDistribution: 'Admin-verified milestone payout in USDC',
    platforms: ['X', 'YouTube'],
    maxSlots: 25,
    filledSlots: 16,
    status: 'active',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    applicationDeadline: '2026-12-20',
    createdBy: 'system_seed',
    createdAt: null,
    updatedAt: null,
  },
  {
    campaignId: 'camp_verity_prover_testnet',
    projectId: 'proj_verity_zk',
    projectName: 'Verity ZK',
    title: 'Verity Prover Network Testnet Launch',
    summary:
      'Explain client-side ZK proof generation and node operator incentives to Web3 builders and infrastructure researchers.',
    goals:
      'Attract 1,500+ testnet prover setups and establish clear educational documentation across community channels.',
    eligibility:
      'Verified technical writers, ZK researchers, and developer-focused video educators.',
    requirements:
      'Step-by-step prover setup thread or tutorial article with verifiable testnet deployment transaction link.',
    bannerUrl: CAMPAIGN_ZK_BANNER,
    rewardPool: 18000,
    currency: 'USDC',
    rewardTerms:
      'Fixed 500 USDC per approved guide plus top-5 engagement pool share.',
    rewardDistribution: 'Manual verification & settlement on completion',
    platforms: ['X', 'Substack', 'YouTube'],
    maxSlots: 20,
    filledSlots: 11,
    status: 'active',
    startDate: '2026-12-01',
    endDate: '2027-01-05',
    applicationDeadline: '2026-12-22',
    createdBy: 'system_seed',
    createdAt: null,
    updatedAt: null,
  },
  {
    campaignId: 'camp_aetheris_dev_grant',
    projectId: 'proj_aetheris_l2',
    projectName: 'Aetheris Rollup',
    title: 'Aetheris Builder Grants Spotlight',
    summary:
      'Profile early ecosystem teams deploying perpetuals and intent solvers on Aetheris.',
    goals:
      'Spotlight 8 flagship ecosystem teams through structured founder interviews and ecosystem maps.',
    eligibility:
      'Approved BUILDERS creators with interview or podcast production portfolio.',
    requirements:
      '20-minute founder interview or written ecosystem spotlight published across X and YouTube.',
    bannerUrl: CAMPAIGN_L2_BANNER,
    rewardPool: 12000,
    currency: 'USDC',
    rewardTerms: '1,200 USDC per completed team spotlight.',
    rewardDistribution: 'Paid upon final admin review',
    platforms: ['YouTube', 'X'],
    maxSlots: 10,
    filledSlots: 4,
    status: 'active',
    startDate: '2026-12-01',
    endDate: '2027-01-31',
    applicationDeadline: '2026-12-28',
    createdBy: 'system_seed',
    createdAt: null,
    updatedAt: null,
  },
];

export const SAMPLE_CREATORS: CreatorProfile[] = [
  {
    uid: 'sample_creator_aria',
    username: 'ariachen_eth',
    displayName: 'Aria Chen',
    avatarUrl: CREATOR_ARIA_AVATAR,
    country: 'Singapore',
    showCountry: true,
    bio: 'Protocol researcher dissecting Layer-2 rollups, MEV architecture, and tokenomics for institutional and builder audiences.',
    xUrl: 'https://x.com/ariachen_eth',
    youtubeUrl: 'https://youtube.com/@ariachen',
    portfolioUrl: 'https://ariachen.example.org',
    specialty: 'Protocol Research & X Threads',
    reviewedAudienceSize: 84500,
    creatorScore: 8420,
    weeklyScore: 1940,
    monthlyScore: 5210,
    verifiedViews: 412000,
    verifiedEngagement: 19400,
    completedCampaigns: 9,
    pinned: true,
    isPublic: true,
    verificationStatus: 'approved',
    updatedAt: null,
  },
  {
    uid: 'sample_creator_marcus',
    username: 'marcus_onchain',
    displayName: 'Marcus Vance',
    avatarUrl: CREATOR_MARCUS_AVATAR,
    country: 'United Kingdom',
    showCountry: true,
    bio: 'Technical video producer creating deep-dive protocol walkthroughs, developer tooling benchmarks, and DeFi security breakdowns.',
    xUrl: 'https://x.com/marcus_onchain',
    youtubeUrl: 'https://youtube.com/@marcusonchain',
    portfolioUrl: 'https://marcusonchain.example.org',
    specialty: 'Technical Video & Walkthroughs',
    reviewedAudienceSize: 61200,
    creatorScore: 6890,
    weeklyScore: 1510,
    monthlyScore: 4180,
    verifiedViews: 328000,
    verifiedEngagement: 14850,
    pinned: true,
    completedCampaigns: 7,
    isPublic: true,
    verificationStatus: 'approved',
    updatedAt: null,
  },
  {
    uid: 'sample_creator_soren',
    username: 'soren_zk',
    displayName: 'Soren Lindqvist',
    avatarUrl: CREATOR_SOREN_AVATAR,
    country: 'Sweden',
    showCountry: true,
    bio: 'Zero-knowledge cryptography educator writing clear visual guides on proof systems, modular DA layers, and privacy tooling.',
    xUrl: 'https://x.com/soren_zk',
    portfolioUrl: 'https://sorenzk.example.org',
    specialty: 'ZK & Cryptography Writing',
    reviewedAudienceSize: 38900,
    creatorScore: 5140,
    weeklyScore: 1120,
    monthlyScore: 3040,
    verifiedViews: 215000,
    verifiedEngagement: 10920,
    completedCampaigns: 5,
    isPublic: true,
    verificationStatus: 'approved',
    updatedAt: null,
  },
  {
    uid: 'sample_creator_elena',
    username: 'elena_defi',
    displayName: 'Elena Morales',
    avatarUrl: CREATOR_ELENA_AVATAR,
    country: 'Spain',
    showCountry: true,
    bio: 'DeFi strategist and podcast host interviewing protocol founders, liquidity architects, and on-chain risk analysts.',
    xUrl: 'https://x.com/elena_defi',
    youtubeUrl: 'https://youtube.com/@elenadefi',
    specialty: 'DeFi Strategy & Podcasts',
    reviewedAudienceSize: 52400,
    creatorScore: 6120,
    weeklyScore: 1380,
    monthlyScore: 3820,
    verifiedViews: 289000,
    verifiedEngagement: 13100,
    completedCampaigns: 6,
    isPublic: true,
    verificationStatus: 'approved',
    updatedAt: null,
  },
  {
    uid: 'sample_creator_kenji',
    username: 'kenji_solidity',
    displayName: 'Kenji Takahashi',
    avatarUrl: CREATOR_KENJI_AVATAR,
    country: 'Japan',
    showCountry: true,
    bio: 'Smart contract auditor and developer educator breaking down EVM upgrades, account abstraction, and gas optimization.',
    xUrl: 'https://x.com/kenji_solidity',
    specialty: 'Smart Contract Security',
    reviewedAudienceSize: 44100,
    creatorScore: 5680,
    weeklyScore: 1240,
    monthlyScore: 3490,
    verifiedViews: 244000,
    verifiedEngagement: 11640,
    completedCampaigns: 6,
    isPublic: true,
    verificationStatus: 'approved',
    updatedAt: null,
  },
  {
    uid: 'sample_creator_nadia',
    username: 'nadia_builders',
    displayName: 'Nadia Al-Mansoor',
    avatarUrl: CREATOR_NADIA_AVATAR,
    country: 'UAE',
    showCountry: true,
    bio: 'Ecosystem analyst publishing governance deep-dives, DAO treasury reports, and institutional adoption briefings.',
    xUrl: 'https://x.com/nadia_builders',
    specialty: 'Governance & Ecosystem Reports',
    reviewedAudienceSize: 47800,
    creatorScore: 5490,
    weeklyScore: 1190,
    monthlyScore: 3310,
    verifiedViews: 231000,
    verifiedEngagement: 11200,
    completedCampaigns: 5,
    isPublic: true,
    verificationStatus: 'approved',
    updatedAt: null,
  },
];
