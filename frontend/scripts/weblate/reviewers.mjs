import { apiPath, list } from './upload.mjs';

// Weblate group selection modes (weblate.auth.data SELECTION_*).
const SELECTION = {
  manual: 0,
  all: 1,
  componentList: 2,
  allPublic: 3,
  allProtected: 4,
};
const ACCESS = { public: 0, protected: 1 };
const REVIEW_PERMISSION = 'unit.review';
const REVIEW_ROLE = 'Review strings';
const SOURCE_LOCALE = 'en';
const SLUG = /^[a-z0-9_-]+$/;
const USERNAME = /^[\w.@+-]{1,150}$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Za-z]+)?$/;

const last = (url) => url.split('/').filter(Boolean).at(-1);
const sorted = (values) => [...values].sort();
const same = (a, b) => sorted(a).join() === sorted(b).join();
export const groupName = (entry) => `Review ${entry.name}`;

function isPastDate(value, today) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(`${value}T00:00:00Z`);
  return date.toISOString().startsWith(value) && date <= today;
}

export function validateRegister(register, locales, today = new Date()) {
  if (!SLUG.test(register?.project ?? '') || !Array.isArray(register.languages))
    throw new Error('Reviewer register needs a project slug and languages');
  const seen = new Set();
  const codes = new Set();
  const reviewers = new Set();
  for (const entry of register.languages) {
    const { locale, weblate, name, reviewer, rightsGiven } = entry ?? {};
    if (!locales.includes(locale) || seen.has(locale))
      throw new Error(`Unknown or duplicate locale ${locale}`);
    seen.add(locale);
    if (!LANGUAGE.test(weblate ?? '') || codes.has(weblate) || !name?.trim())
      throw new Error(`${locale}: invalid Weblate language or name`);
    codes.add(weblate);
    if ((reviewer == null) !== (rightsGiven == null))
      throw new Error(`${name}: reviewer and rightsGiven are set together`);
    if (reviewer == null) continue;
    if (typeof reviewer !== 'string' || !USERNAME.test(reviewer))
      throw new Error(`${name}: invalid reviewer username`);
    if (!isPastDate(rightsGiven, today))
      throw new Error(`${name}: rightsGiven must be a real past YYYY-MM-DD`);
    if (reviewers.has(reviewer))
      throw new Error(`${reviewer} reviews more than one language`);
    reviewers.add(reviewer);
  }
  for (const locale of locales)
    if (!seen.has(locale))
      throw new Error(`Register is missing locale ${locale}`);
  return register;
}

export const pendingLanguages = (register) =>
  register.languages
    .filter((entry) => entry.reviewer == null)
    .map((entry) => entry.name);

async function load(register, { request, baseUrl }) {
  const slug = register.project;
  const [project, languages, roles, groups, users] = await Promise.all([
    request(`projects/${slug}/`),
    request(`projects/${slug}/languages/`),
    list(request, 'roles/?page_size=1000', baseUrl),
    list(request, 'groups/?page_size=1000', baseUrl),
    list(request, 'users/?page_size=1000', baseUrl),
  ]);
  const role = roles.find((item) => item.name === REVIEW_ROLE);
  if (!role?.permissions.includes(REVIEW_PERMISSION))
    throw new Error(
      `Weblate has no "${REVIEW_ROLE}" role with ${REVIEW_PERMISSION}`,
    );
  return {
    project,
    languages: languages.map((language) => language.code),
    reviewRoles: new Set(
      roles
        .filter((item) => item.permissions.includes(REVIEW_PERMISSION))
        .map((item) => String(item.id)),
    ),
    role,
    groups,
    users: new Map(users.map((user) => [user.username, user])),
  };
}

const findGroup = (state, entry) =>
  state.groups.find(
    (group) =>
      group.name === groupName(entry) &&
      group.defining_project === state.project.url,
  );

const membersOf = (state, group) =>
  sorted(
    [...state.users.values()]
      .filter((user) =>
        user.groups.some((url) => last(url) === String(group.id)),
      )
      .map((user) => user.username),
  );

// Unknown selection modes count as covering the project, so a newer Weblate
// mode can only make the check stricter.
function coversProject(group, project) {
  switch (group.project_selection) {
    case SELECTION.manual:
      return (
        group.projects.some((url) => last(url) === project.slug) ||
        (group.components ?? []).some((url) =>
          url.includes(`/components/${project.slug}/`),
        )
      );
    case SELECTION.allPublic:
      return project.access_control === ACCESS.public;
    case SELECTION.allProtected:
      return project.access_control === ACCESS.protected;
    default:
      return true;
  }
}

// Languages of the project this user can approve, from every group they are in.
function approvable(user, state, sourceCode) {
  const byId = new Map(state.groups.map((group) => [String(group.id), group]));
  const codes = new Set();
  for (const url of user.groups) {
    const group = byId.get(last(url));
    if (
      !group ||
      !group.roles.some((role) => state.reviewRoles.has(last(role))) ||
      !coversProject(group, state.project)
    )
      continue;
    const scope =
      group.language_selection === SELECTION.all
        ? state.languages
        : group.languages
            .map(last)
            .filter((code) => state.languages.includes(code));
    scope.forEach((code) => codes.add(code));
  }
  // Weblate offers Approve only where the project has review switched on.
  for (const code of codes)
    if (
      code === sourceCode
        ? !state.project.source_review
        : !state.project.translation_review
    )
      codes.delete(code);
  return sorted(codes);
}

function preflight(register, state) {
  for (const entry of register.languages) {
    if (!state.languages.includes(entry.weblate))
      throw new Error(
        `${entry.name} (${entry.weblate}) is not a language of project ${register.project}`,
      );
    if (entry.reviewer && !state.users.has(entry.reviewer))
      throw new Error(
        `${entry.reviewer} has no Weblate account; they must register first`,
      );
  }
}

export async function syncReviewers(register, options) {
  const { request } = options;
  const state = await load(register, options);
  preflight(register, state);
  const changes = [];
  for (const entry of register.languages) {
    const name = groupName(entry);
    let group = findGroup(state, entry);
    if (!group) {
      group = await request('groups/', {
        method: 'POST',
        body: {
          name,
          defining_project: state.project.url,
          project_selection: SELECTION.manual,
          language_selection: SELECTION.manual,
        },
      });
      state.groups.push(group);
      changes.push(`${name}: created`);
    } else if (
      group.project_selection !== SELECTION.manual ||
      group.language_selection !== SELECTION.manual
    ) {
      await request(`groups/${group.id}/`, {
        method: 'PATCH',
        body: {
          project_selection: SELECTION.manual,
          language_selection: SELECTION.manual,
        },
      });
      group.project_selection = group.language_selection = SELECTION.manual;
      changes.push(`${name}: scope set to the listed language and project`);
    }
    const roles = group.roles.map(last);
    for (const role of roles.filter((role) => role !== String(state.role.id))) {
      await request(`groups/${group.id}/roles/${role}/`, { method: 'DELETE' });
      changes.push(`${name}: removed role ${role}`);
    }
    if (!roles.includes(String(state.role.id))) {
      await request(`groups/${group.id}/roles/`, {
        method: 'POST',
        body: { role_id: state.role.id },
      });
      changes.push(`${name}: added role ${state.role.id}`);
    }
    const languages = group.languages.map(last);
    for (const code of languages.filter((code) => code !== entry.weblate)) {
      await request(`groups/${group.id}/languages/${code}/`, {
        method: 'DELETE',
      });
      changes.push(`${name}: removed language ${code}`);
    }
    if (!languages.includes(entry.weblate)) {
      await request(`groups/${group.id}/languages/`, {
        method: 'POST',
        body: { language_code: entry.weblate },
      });
      changes.push(`${name}: added language ${entry.weblate}`);
    }
    const projects = group.projects.map(last);
    for (const slug of projects.filter((slug) => slug !== state.project.slug)) {
      const other = await request(`projects/${slug}/`);
      await request(`groups/${group.id}/projects/${other.id}/`, {
        method: 'DELETE',
      });
      changes.push(`${name}: removed project ${slug}`);
    }
    if (!projects.includes(state.project.slug)) {
      await request(`groups/${group.id}/projects/`, {
        method: 'POST',
        body: { project_id: state.project.id },
      });
      changes.push(`${name}: added project ${state.project.slug}`);
    }
    for (const url of group.components ?? []) {
      const component = await request(apiPath(url, options.baseUrl));
      await request(`groups/${group.id}/components/${component.id}/`, {
        method: 'DELETE',
      });
      changes.push(
        `${name}: removed component ${url.split('/').filter(Boolean).slice(-2).join('/')}`,
      );
    }
    const wanted = entry.reviewer ? [entry.reviewer] : [];
    const members = membersOf(state, group);
    for (const member of members.filter((m) => !wanted.includes(m))) {
      await request(`users/${encodeURIComponent(member)}/groups/`, {
        method: 'DELETE',
        body: { group_id: group.id },
      });
      changes.push(`${name}: removed ${member}`);
    }
    for (const member of wanted.filter((m) => !members.includes(m))) {
      await request(`users/${encodeURIComponent(member)}/groups/`, {
        method: 'POST',
        body: { group_id: group.id },
      });
      changes.push(`${name}: added ${member}`);
    }
  }
  return { changes };
}

export async function checkReviewers(register, options) {
  const state = await load(register, options);
  const source = register.languages.find((e) => e.locale === SOURCE_LOCALE);
  const problems = [];
  const notes = [];
  const reviewers = [];
  if (!state.project.translation_review)
    problems.push(
      `Translation review is off in ${register.project}, so nobody can approve translations`,
    );
  for (const entry of register.languages.filter((e) => e.reviewer)) {
    const who = `${entry.reviewer} (${entry.name})`;
    const user = state.users.get(entry.reviewer);
    if (!user) {
      problems.push(`${who} has no Weblate account`);
      continue;
    }
    if (user.is_active === false)
      problems.push(`${who} has a deactivated Weblate account`);
    if (user.is_superuser) {
      problems.push(`${who} is a superuser and can approve every language`);
      continue;
    }
    const approves = approvable(user, state, source?.weblate);
    reviewers.push({
      language: entry.name,
      reviewer: entry.reviewer,
      approves,
    });
    const waitsForSource = entry === source && !state.project.source_review;
    if (waitsForSource)
      notes.push(
        `${entry.name}: source review is off in ${register.project}, so ${entry.reviewer} cannot approve ${entry.name} until a maintainer turns it on`,
      );
    else if (!approves.includes(entry.weblate))
      problems.push(`${who} cannot approve ${entry.weblate}`);
    const extra = approves.filter((code) => code !== entry.weblate);
    if (extra.length)
      problems.push(`${who} can also approve ${extra.join(', ')}`);
  }
  for (const entry of register.languages) {
    const name = groupName(entry);
    const group = findGroup(state, entry);
    if (!group) {
      problems.push(`${name}: group is missing`);
      continue;
    }
    if (
      group.project_selection !== SELECTION.manual ||
      group.language_selection !== SELECTION.manual
    )
      problems.push(
        `${name}: scope is not limited to the listed language and project`,
      );
    if (!same(group.roles.map(last), [String(state.role.id)]))
      problems.push(`${name}: roles should be only ${REVIEW_ROLE}`);
    if (!same(group.languages.map(last), [entry.weblate]))
      problems.push(`${name}: languages should be only ${entry.weblate}`);
    if (!same(group.projects.map(last), [state.project.slug]))
      problems.push(`${name}: projects should be only ${state.project.slug}`);
    if (group.components?.length)
      problems.push(`${name}: components should be none`);
    const members = membersOf(state, group);
    const wanted = entry.reviewer ? [entry.reviewer] : [];
    if (!same(members, wanted))
      problems.push(
        `${name}: members are ${members.join(', ') || 'none'}, expected ${wanted.join(', ') || 'none'}`,
      );
  }
  return { problems, notes, reviewers };
}
