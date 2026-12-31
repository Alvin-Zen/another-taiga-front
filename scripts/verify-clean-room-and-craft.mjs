#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');

const errors = [];

function recordError(category, message) {
  errors.push({ category, message });
}

function relativePath(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join('/');
}

/**
 * Normalizes a license field from package-lock.json to a string.
 */
function extractLicenseString(entry) {
  if (!entry || typeof entry !== 'object') return '';
  if (typeof entry.license === 'string') return entry.license.trim();
  if (entry.license && typeof entry.license === 'object' && typeof entry.license.type === 'string') {
    return entry.license.type.trim();
  }
  if (Array.isArray(entry.licenses)) {
    return entry.licenses
      .map((item) => (typeof item === 'string' ? item : item?.type ?? ''))
      .filter(Boolean)
      .join(' OR ');
  }
  return '';
}

/**
 * Rejects GPL / AGPL copyleft dependencies.
 * Evaluates SPDX boolean expressions with standard precedence: () > AND > OR.
 * A branch is considered disallowed if choosing it would require GPL/AGPL terms.
 */
const COPYLEFT_RE = /(?:^|[^A-Za-z0-9])A?GPL(?:[-.\s]?\d|\b)/i;

function tokenizeSpdx(expr) {
  const tokens = [];
  const re = /\(|\)|[^\s()]+/g;
  let match;
  while ((match = re.exec(expr)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

function isDisallowedCopyleft(licenseExpr) {
  if (!licenseExpr) return false;
  const tokens = tokenizeSpdx(licenseExpr.trim());
  if (tokens.length === 0) return false;

  let pos = 0;
  let parseError = false;

  // Returns true if the expression forces a disallowed GPL/AGPL license
  function parseOr() {
    let result = parseAnd();
    while (pos < tokens.length && tokens[pos].toUpperCase() === 'OR') {
      pos += 1;
      const right = parseAnd();
      result = result && right;
    }
    return result;
  }

  function parseAnd() {
    let result = parsePrimary();
    while (pos < tokens.length && tokens[pos].toUpperCase() === 'AND') {
      pos += 1;
      const right = parsePrimary();
      result = result || right;
    }
    return result;
  }

  function parsePrimary() {
    const token = tokens[pos];
    if (!token) {
      parseError = true;
      return false;
    }
    if (token === '(') {
      pos += 1;
      const inner = parseOr();
      if (tokens[pos] === ')') {
        pos += 1;
      } else {
        parseError = true;
      }
      return inner;
    }
    if (token === ')') {
      parseError = true;
      return false;
    }
    const parts = [token];
    pos += 1;
    // Consume multi-word identifiers like "GPL 3.0" or "MIT WITH Classpath-exception-2.0"
    while (
      pos < tokens.length &&
      tokens[pos] !== '(' &&
      tokens[pos] !== ')' &&
      tokens[pos].toUpperCase() !== 'AND' &&
      tokens[pos].toUpperCase() !== 'OR'
    ) {
      parts.push(tokens[pos]);
      pos += 1;
    }
    return COPYLEFT_RE.test(parts.join(' '));
  }

  const disallowed = parseOr();
  if (parseError || pos !== tokens.length) {
    return COPYLEFT_RE.test(licenseExpr);
  }
  return disallowed;
}

function checkPackageLockLicenses() {
  const lockPath = path.join(repoRoot, 'package-lock.json');
  if (!fs.existsSync(lockPath)) {
    recordError('license', 'package-lock.json is missing.');
    return;
  }

  let lock;
  try {
    lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  } catch (err) {
    recordError('license', `Failed to parse package-lock.json: ${err.message}`);
    return;
  }

  let checkedCount = 0;

  if (lock.packages && typeof lock.packages === 'object') {
    for (const [pkgKey, pkg] of Object.entries(lock.packages)) {
      if (!pkgKey) continue; // skip root project entry
      const license = extractLicenseString(pkg);
      checkedCount += 1;
      if (isDisallowedCopyleft(license)) {
        const version = pkg?.version ? `@${pkg.version}` : '';
        recordError('license', `Disallowed GPL/AGPL dependency: ${pkgKey}${version} (${license})`);
      }
    }
  } else if (lock.dependencies && typeof lock.dependencies === 'object') {
    const visit = (deps, prefix = '') => {
      for (const [name, dep] of Object.entries(deps)) {
        const id = prefix ? `${prefix} > ${name}` : name;
        const license = extractLicenseString(dep);
        checkedCount += 1;
        if (isDisallowedCopyleft(license)) {
          const version = dep?.version ? `@${dep.version}` : '';
          recordError('license', `Disallowed GPL/AGPL dependency: ${id}${version} (${license})`);
        }
        if (dep?.dependencies && typeof dep.dependencies === 'object') {
          visit(dep.dependencies, id);
        }
      }
    };
    visit(lock.dependencies);
  }

  console.log(`[license] Scanned ${checkedCount} package entries in package-lock.json`);
}

function checkDesignCharterAndDist() {
  const designPath = path.join(repoRoot, 'docs/design/DESIGN.md');
  if (!fs.existsSync(designPath)) {
    recordError('design', 'Required design charter docs/design/DESIGN.md is missing.');
  } else {
    const stat = fs.statSync(designPath);
    if (!stat.isFile() || stat.size === 0) {
      recordError('design', 'docs/design/DESIGN.md exists but is empty or not a regular file.');
    } else {
      console.log('[design] Verified docs/design/DESIGN.md exists');
    }
  }

  const distDir = path.join(repoRoot, 'dist');
  const distConfPath = path.join(distDir, 'conf.json');
  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    recordError('dist', 'dist/ directory is missing. Run "npm run build" before this check.');
  } else if (fs.existsSync(distConfPath)) {
    recordError('dist', 'dist/conf.json must not exist in build artifacts (runtime config contract).');
  } else {
    console.log('[dist] Verified dist/ exists and dist/conf.json is absent');
  }
}

function walkSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath));
    } else if (entry.isFile() && /\.(css|ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

const JS_QUOTE_PREFIX_KEYWORD_RE =
  /(?:^|[^A-Za-z0-9_$])(?:return|case|typeof|void|delete|in|of|new|throw|yield|await|else|do)$/;

/**
 * Replaces comments with spaces while preserving newline positions for accurate
 * line-number reporting. Respects string quotes so URLs or CSS strings stay intact.
 * In TSX files, skips apostrophes attached to words (e.g. "Don't", "users'")
 * so JSX text contractions do not swallow subsequent comments.
 */
function stripComments(source, { allowLineComments, isTsx = false }) {
  let out = '';
  let i = 0;
  let quote = null;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === "'" && isTsx && i > 0 && /[A-Za-z0-9]/.test(source[i - 1])) {
      const lookback = source.slice(Math.max(0, i - 16), i);
      if (!JS_QUOTE_PREFIX_KEYWORD_RE.test(lookback)) {
        out += ch;
        i += 1;
        continue;
      }
    }

    if (ch === '"' || ch === "'" || (allowLineComments && ch === '`')) {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') {
          out += '  ';
          i += 2;
          break;
        }
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    if (allowLineComments && ch === '/' && next === '/') {
      out += '  ';
      i += 2;
      while (i < source.length && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function isHoverHoverMediaQuery(trimmedRule) {
  if (!/^@media\b/i.test(trimmedRule)) return false;
  const queryList = trimmedRule.replace(/^@media\b/i, '').trim();
  const branches = queryList.split(',').map((part) => part.trim()).filter(Boolean);
  if (branches.length === 0) return false;
  return branches.every(
    (branch) =>
      /\(\s*hover\s*:\s*hover\s*\)/i.test(branch) &&
      !/\bnot\s+(?:[a-z]+\s+and\s+)?\(\s*hover\s*:\s*hover\s*\)/i.test(branch)
  );
}

/**
 * Checks CSS content (already comment-stripped) for :hover selectors not enclosed
 * inside an @media (...hover: hover...) block.
 */
function checkCssBareHover(filePath, strippedCss) {
  const rel = relativePath(filePath);
  const blockStack = []; // each entry: { isHoverMedia: boolean }
  let prelude = '';
  let line = 1;
  let i = 0;
  let quote = null;

  const isInsideHoverMedia = () => blockStack.some((frame) => frame.isHoverMedia);

  while (i < strippedCss.length) {
    const ch = strippedCss[i];
    const next = strippedCss[i + 1];

    if (quote) {
      if (ch === '\n') line += 1;
      if (ch === '\\' && i + 1 < strippedCss.length) {
        if (next === '\n') line += 1;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      i += 1;
      continue;
    }

    if (ch === '{') {
      const trimmed = prelude.trim();
      const isMediaRule = /^@media\b/i.test(trimmed);
      const isHoverMedia = isHoverHoverMediaQuery(trimmed);

      if (!isMediaRule && !isInsideHoverMedia() && /:hover(?![A-Za-z0-9_-])/i.test(trimmed)) {
        const hoverOffset = strippedCss.slice(0, i).lastIndexOf(':hover');
        const hoverLine =
          hoverOffset >= 0
            ? strippedCss.slice(0, hoverOffset).split('\n').length
            : line;
        recordError(
          'craft:hover',
          `${rel}:${hoverLine} — bare ":hover" rule is not wrapped in @media (hover: hover).`
        );
      }

      blockStack.push({ isHoverMedia });
      prelude = '';
      i += 1;
      continue;
    }

    if (ch === '}') {
      blockStack.pop();
      prelude = '';
      i += 1;
      continue;
    }

    if (ch === ';') {
      prelude = '';
      i += 1;
      continue;
    }

    if (ch === '\n') line += 1;
    prelude += ch;
    i += 1;
  }
}

const TRANSITION_ALL_CSS_RE = /\btransition(?:-property)?\s*:\s*all\b/i;
const TRANSITION_ALL_CLASS_RE = /(?<![A-Za-z0-9_-])transition-all(?![A-Za-z0-9_-])/;
const VIEWPORT_100VW_RE = /(?<![A-Za-z0-9_.-])100vw(?![A-Za-z0-9_-])/i;

function checkLinePatterns(filePath, strippedContent) {
  const rel = relativePath(filePath);
  const lines = strippedContent.split('\n');

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineText = lines[idx];
    const lineNo = idx + 1;

    if (TRANSITION_ALL_CSS_RE.test(lineText) || TRANSITION_ALL_CLASS_RE.test(lineText)) {
      recordError(
        'craft:motion',
        `${rel}:${lineNo} — disallowed "transition: all" / "transition-all" detected.`
      );
    }

    if (VIEWPORT_100VW_RE.test(lineText)) {
      recordError(
        'craft:layout',
        `${rel}:${lineNo} — disallowed "100vw" detected (use width: 100% / 100dvh).`
      );
    }
  }
}

function checkSourceFiles() {
  const srcDir = path.join(repoRoot, 'src');
  const files = walkSourceFiles(srcDir);

  for (const filePath of files) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const isCss = filePath.endsWith('.css');
    const isTsx = filePath.endsWith('.tsx');
    const stripped = stripComments(raw, { allowLineComments: !isCss, isTsx });

    if (isCss) {
      checkCssBareHover(filePath, stripped);
    }

    checkLinePatterns(filePath, stripped);
  }

  console.log(`[craft] Scanned ${files.length} source files under src/**/*.{css,ts,tsx}`);
}

checkPackageLockLicenses();
checkDesignCharterAndDist();
checkSourceFiles();

if (errors.length > 0) {
  console.error('\nClean-room and craft verification FAILED:');
  for (const err of errors) {
    console.error(`  [${err.category}] ${err.message}`);
  }
  process.exit(1);
}

console.log('\nALL CLEAN-ROOM AND CRAFT CHECKS PASSED');
