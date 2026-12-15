import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "profile", "config.json");
const outDir = path.join(rootDir, "profile", "data");
const outPath = path.join(outDir, "github.json");

const config = JSON.parse(await fs.readFile(configPath, "utf8"));
const username = config.username;
const token = process.env.GITHUB_TOKEN?.trim();

if (!token) {
  console.log("No GITHUB_TOKEN found — skipping GitHub API fetch (cards will show sample data until GitHub Actions runs).");
  process.exit(0);
}

const query = `
query($login: String!, $after: String) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          firstDay
          contributionDays {
            date
            contributionCount
            contributionLevel
            weekday
          }
        }
      }
    }
    pullRequests(states: [OPEN, MERGED, CLOSED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, after: $after) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

async function graphqlRequest(variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${username}-profile-cards`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${text.slice(0, 400)}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

const allRepos = [];
let firstData = null;
let after = null;

while (true) {
  const data = await graphqlRequest({ login: username, after });
  if (!data?.user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }
  if (!firstData) firstData = data.user;
  allRepos.push(...(data.user.repositories.nodes || []));
  if (!data.user.repositories.pageInfo.hasNextPage) break;
  after = data.user.repositories.pageInfo.endCursor;
}

const langTotals = new Map();
let totalStars = 0;

for (const repo of allRepos) {
  totalStars += repo.stargazerCount || 0;
  for (const edge of repo.languages?.edges || []) {
    const name = edge.node?.name;
    if (!name) continue;
    const prev = langTotals.get(name) || { name, size: 0, color: edge.node.color || null };
    prev.size += edge.size || 0;
    langTotals.set(name, prev);
  }
}

const languages = [...langTotals.values()]
  .filter((l) => l.size > 0)
  .sort((a, b) => b.size - a.size);

const cc = firstData.contributionsCollection;
const weeks = cc.contributionCalendar.weeks.map((week) => ({
  firstDay: week.firstDay,
  days: week.contributionDays.map((day) => ({
    date: day.date,
    count: day.contributionCount,
    level: levelToNum(day.contributionLevel),
    weekday: day.weekday,
  })),
}));

function levelToNum(level) {
  switch (level) {
    case "FIRST_QUARTILE":
      return 1;
    case "SECOND_QUARTILE":
      return 2;
    case "THIRD_QUARTILE":
      return 3;
    case "FOURTH_QUARTILE":
      return 4;
    default:
      return 0;
  }
}

const commits =
  (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0);
const prs = Math.max(
  cc.totalPullRequestContributions || 0,
  firstData.pullRequests?.totalCount || 0
);
const issues = Math.max(
  cc.totalIssueContributions || 0,
  firstData.issues?.totalCount || 0
);

const output = {
  generatedAt: new Date().toISOString(),
  isSample: false,
  username: firstData.login,
  followers: firstData.followers?.totalCount || 0,
  stats: {
    commits,
    prs,
    issues,
    stars: totalStars,
    repos: firstData.repositories.totalCount || allRepos.length,
  },
  languages,
  calendar: {
    totalContributions: cc.contributionCalendar.totalContributions || 0,
    weeks,
  },
};

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(outPath, JSON.stringify(output, null, 2) + "\n", "utf8");
console.log(
  `Saved GitHub data for ${username}: ${output.stats.commits} commits, ${output.stats.prs} PRs, ${output.stats.issues} issues, ${output.stats.stars} stars, ${output.stats.repos} repos, ${output.calendar.totalContributions} contributions.`
);
