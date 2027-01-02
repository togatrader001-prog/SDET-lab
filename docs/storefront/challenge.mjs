#!/usr/bin/env node
/**
 * Storefront pricing test challenge runner (S04).
 *
 * Run from docs/storefront:
 *   node challenge.mjs
 *
 * Runs your actual pricing.test.mjs against two isolated disposable copies of
 * pricing.mjs (a correct control copy and a defective boundary-bug copy).
 * Your original pricing.mjs and pricing.test.mjs files are never modified.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = dirname(SCRIPT_PATH);
export const DEFAULT_TEST_PATH = join(SCRIPT_DIR, 'pricing.test.mjs');
export const DEFAULT_TIMEOUT_MS = 5000;
export const TEMP_DIR_PREFIX = 'sdet-storefront-challenge-';
const MAX_BUFFER_BYTES = 1024 * 1024;

function buildPricingSource(inclusiveBoundary) {
  const operator = inclusiveBoundary ? '>=' : '>';
  return `export const FREE_SHIPPING_THRESHOLD_CENTS = 5000;
export const STANDARD_SHIPPING_CENTS = 500;

export function quote(subtotalCents) {
  if (typeof subtotalCents !== 'number' || !Number.isInteger(subtotalCents)) {
    throw new TypeError('subtotalCents must be an integer number of cents');
  }
  if (subtotalCents < 0) {
    throw new RangeError('subtotalCents must be non-negative');
  }

  const shipping =
    subtotalCents === 0 || subtotalCents ${operator} FREE_SHIPPING_THRESHOLD_CENTS
      ? 0
      : STANDARD_SHIPPING_CENTS;

  return {
    subtotal: subtotalCents,
    shipping,
    total: subtotalCents + shipping,
  };
}
`;
}

export const PRICING_VARIANTS = Object.freeze({
  correct: Object.freeze({
    id: 'correct',
    label: 'Correct pricing copy (control: free shipping at >= $50.00)',
    source: buildPricingSource(true),
  }),
  defective: Object.freeze({
    id: 'defective',
    label: 'Defective pricing copy (boundary defect: strict > $50.00)',
    source: buildPricingSource(false),
  }),
});

function unquoteYamlScalar(raw) {
  const value = raw.trim();
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

function parseYamlDiagnostics(lines, startIndex, baseIndent) {
  const fields = {};
  let index = startIndex;
  const fieldIndent = baseIndent + 2;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;

    if (indent === fieldIndent && trimmed === '...') {
      index += 1;
      break;
    }

    if (indent === fieldIndent) {
      const keyMatch = /^([A-Za-z_][A-Za-z0-9_]*):(?:\s*(.*))?$/.exec(trimmed);
      if (keyMatch) {
        const [, key, rest = ''] = keyMatch;
        if (rest === '|-' || rest === '|' || rest === '>-' || rest === '>') {
          const blockLines = [];
          index += 1;
          while (index < lines.length) {
            const nextLine = lines[index];
            const nextIndent = nextLine.length - nextLine.trimStart().length;
            if (nextLine.trim() === '' || nextIndent > fieldIndent) {
              blockLines.push(nextLine.slice(Math.min(nextLine.length, fieldIndent + 2)));
              index += 1;
            } else {
              break;
            }
          }
          fields[key] = blockLines.join('\n').trim();
          continue;
        }
        fields[key] = unquoteYamlScalar(rest);
      }
    }
    index += 1;
  }

  return { fields, nextIndex: index };
}

export function parseTapReport(tapText) {
  const normalized = typeof tapText === 'string' ? tapText.replace(/\r\n?/g, '\n') : '';
  const lines = normalized.length > 0 ? normalized.split('\n') : [];

  const counts = {
    tests: 0,
    suites: 0,
    pass: 0,
    fail: 0,
    cancelled: 0,
    skipped: 0,
    todo: 0,
  };
  let hasSummary = false;
  const failures = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    const summaryMatch = /^# (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(line);
    if (summaryMatch) {
      counts[summaryMatch[1]] = Number(summaryMatch[2]);
      if (summaryMatch[1] === 'tests') {
        hasSummary = true;
      }
      continue;
    }

    const notOkMatch = /^(\s*)not ok \d+ - (.+)$/.exec(line);
    if (notOkMatch) {
      const baseIndent = notOkMatch[1].length;
      const title = notOkMatch[2].trim();
      let fields = {};

      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const nextIndent = nextLine.length - nextLine.trimStart().length;
        if (nextIndent === baseIndent + 2 && nextLine.trim() === '---') {
          const parsed = parseYamlDiagnostics(lines, i + 2, baseIndent);
          fields = parsed.fields;
          i = parsed.nextIndex - 1;
        }
      }

      const failureType = fields.failureType || null;
      const code = fields.code || null;
      const name = fields.name || null;
      const error = fields.error || '';
      const isRollup = failureType === 'subtestsFailed';
      const isAssertion =
        !isRollup &&
        (failureType === null || failureType === 'testCodeFailure') &&
        (code === 'ERR_ASSERTION' || name === 'AssertionError');

      failures.push({
        title,
        type: fields.type || null,
        failureType,
        code,
        name,
        error,
        isRollup,
        isAssertion,
      });
    }
  }

  const leafFailures = failures.filter((item) => !item.isRollup);
  const assertionFailures = leafFailures.filter((item) => item.isAssertion);
  const nonAssertionFailures = leafFailures.filter((item) => !item.isAssertion);

  return {
    hasSummary,
    counts,
    failures,
    assertionFailures,
    nonAssertionFailures,
  };
}

function summarizeErrorDetail(run) {
  if (run.timedOut) {
    return `Timed out after ${run.timeoutMs} ms`;
  }
  if (run.spawnError) {
    return run.spawnError;
  }
  if (run.nonAssertionFailures.length > 0) {
    const first = run.nonAssertionFailures[0];
    const kind = first.name || first.failureType || first.code || 'Error';
    const firstLine = first.error.split('\n').find((line) => line.trim()) || '';
    return firstLine ? `${first.title} (${kind}: ${firstLine})` : `${first.title} (${kind})`;
  }
  const stderrLine = run.stderr
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /^(SyntaxError|ReferenceError|TypeError|RangeError|Error|ERR_[A-Z_]+):/.test(line));
  if (stderrLine) {
    return stderrLine;
  }
  const fallbackStderr = run.stderr
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (fallbackStderr) {
    return fallbackStderr;
  }
  if (!run.hasSummary || run.counts.tests === 0) {
    return 'No tests were executed by node:test';
  }
  if (run.counts.pass === 0 && run.counts.fail === 0) {
    return 'No tests passed (all tests were skipped or todo)';
  }
  if (run.counts.cancelled > 0) {
    return `${run.counts.cancelled} test(s) cancelled`;
  }
  return `Process exited with status ${run.exitCode ?? 'null'}`;
}

function buildChildEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  return env;
}

function runSingleVariant({ variant, testSource, timeoutMs }) {
  const workDir = mkdtempSync(join(tmpdir(), TEMP_DIR_PREFIX));
  let child;
  let tapText = '';

  try {
    writeFileSync(join(workDir, 'pricing.mjs'), variant.source, 'utf8');
    writeFileSync(join(workDir, 'pricing.test.mjs'), testSource, 'utf8');
    const tapPath = join(workDir, '.challenge-report.tap');

    child = spawnSync(
      process.execPath,
      [
        '--test-reporter=tap',
        `--test-reporter-destination=${tapPath}`,
        'pricing.test.mjs',
      ],
      {
        cwd: workDir,
        env: buildChildEnv(),
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: MAX_BUFFER_BYTES,
        windowsHide: true,
      }
    );

    if (existsSync(tapPath)) {
      tapText = readFileSync(tapPath, 'utf8');
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }

  const parsed = parseTapReport(tapText);
  const timedOut = child.error?.code === 'ETIMEDOUT';
  const spawnError = child.error && !timedOut ? child.error.message : null;
  const exitCode = child.status;
  const signal = child.signal || null;
  const stdout = child.stdout || '';
  const stderr = child.stderr || '';

  const isCleanPass =
    !timedOut &&
    !spawnError &&
    signal === null &&
    exitCode === 0 &&
    parsed.hasSummary &&
    parsed.counts.tests > 0 &&
    parsed.counts.pass > 0 &&
    parsed.counts.fail === 0 &&
    parsed.counts.cancelled === 0 &&
    parsed.nonAssertionFailures.length === 0;

  const isAssertionFailure =
    !timedOut &&
    !spawnError &&
    signal === null &&
    exitCode !== 0 &&
    parsed.hasSummary &&
    parsed.counts.tests > 0 &&
    parsed.counts.fail > 0 &&
    parsed.counts.cancelled === 0 &&
    parsed.assertionFailures.length > 0 &&
    parsed.nonAssertionFailures.length === 0;

  const status = isCleanPass
    ? 'passed'
    : isAssertionFailure
      ? 'assertion-failed'
      : 'error';

  const result = {
    variant: variant.id,
    label: variant.label,
    status,
    exitCode,
    signal,
    timedOut,
    timeoutMs,
    spawnError,
    hasSummary: parsed.hasSummary,
    counts: parsed.counts,
    failures: parsed.failures,
    assertionFailures: parsed.assertionFailures,
    nonAssertionFailures: parsed.nonAssertionFailures,
    stdout,
    stderr,
    detail: '',
  };

  if (status === 'error') {
    result.detail = summarizeErrorDetail(result);
  }

  return result;
}

export function runChallenge({
  testFilePath = DEFAULT_TEST_PATH,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('timeoutMs must be a positive finite number');
  }

  const resolvedTestPath = resolve(testFilePath);
  if (!existsSync(resolvedTestPath)) {
    throw new Error(`Test file not found: ${resolvedTestPath}`);
  }

  const testSource = readFileSync(resolvedTestPath, 'utf8');
  const correct = runSingleVariant({
    variant: PRICING_VARIANTS.correct,
    testSource,
    timeoutMs,
  });
  const defective = runSingleVariant({
    variant: PRICING_VARIANTS.defective,
    testSource,
    timeoutMs,
  });

  let outcome;
  let detected = false;
  let summary;
  let guidance;

  if (correct.status === 'passed' && defective.status === 'assertion-failed') {
    outcome = 'detected';
    detected = true;
    summary = 'DEFECT CAUGHT';
    guidance =
      'Your test file passed on the correct pricing copy and failed an assertion only on the defective copy.';
  } else if (correct.status === 'passed' && defective.status === 'passed') {
    outcome = 'not-detected';
    detected = false;
    summary = 'DEFECT NOT CAUGHT';
    guidance =
      'Your test file passed on both the correct copy and the defective copy. Add a boundary assertion at $50.00 (5000 cents) so it passes on the correct copy and fails on the defective copy.';
  } else {
    outcome = 'inconclusive';
    detected = false;
    summary = 'NOT PROOF OF DETECTION';
    if (correct.status === 'assertion-failed') {
      guidance =
        'Your test failed on the correct pricing copy (control), so this run cannot prove defect detection. Check your assertions against the $50.00 free-shipping rule and rerun.';
    } else {
      guidance =
        'An execution error, timeout, zero-test run, or non-assertion failure occurred. Arbitrary errors are not proof of defect detection.';
    }
  }

  return {
    testFilePath: resolvedTestPath,
    timeoutMs,
    correct,
    defective,
    outcome,
    detected,
    summary,
    guidance,
  };
}

function formatRunLines(indexLabel, run) {
  const lines = [`[${indexLabel}] ${run.label}`];
  const countSummary = `${run.counts.pass} passed, ${run.counts.fail} failed`;

  if (run.status === 'passed') {
    lines.push(`  Result: PASS (${countSummary})`);
  } else if (run.status === 'assertion-failed') {
    lines.push(`  Result: FAIL (assertion failure; ${countSummary})`);
    lines.push('  Failed assertions:');
    for (const failure of run.assertionFailures) {
      lines.push(`    - ${failure.title} (${failure.name || failure.code || 'AssertionError'})`);
    }
  } else {
    const codeTag = run.timedOut
      ? `timeout after ${run.timeoutMs} ms`
      : `exit ${run.exitCode ?? 'null'}`;
    lines.push(`  Result: ERROR (${codeTag})`);
    if (run.detail) {
      lines.push(`  Details: ${run.detail}`);
    }
  }

  return lines;
}

export function formatChallengeReport(result, { cwd = process.cwd() } = {}) {
  const rel = relative(cwd, result.testFilePath);
  const displayPath = rel && !rel.startsWith('..') ? rel.replaceAll('\\', '/') : result.testFilePath;

  return [
    'Storefront Pricing Challenge',
    `Test file: ${displayPath}`,
    'Isolation: disposable correct and defective pricing.mjs copies (originals untouched)',
    '',
    ...formatRunLines('1/2', result.correct),
    '',
    ...formatRunLines('2/2', result.defective),
    '',
    `Summary: ${result.summary}`,
    result.guidance,
  ].join('\n');
}

function parseCliArgs(argv) {
  let testFilePath = DEFAULT_TEST_PATH;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let help = false;
  let positionalSeen = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--timeout') {
      const raw = argv[i + 1];
      const parsed = Number(raw);
      if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('Option --timeout requires a positive number of milliseconds.');
      }
      timeoutMs = Math.trunc(parsed);
      i += 1;
    } else if (arg.startsWith('--timeout=')) {
      const parsed = Number(arg.slice('--timeout='.length));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('Option --timeout requires a positive number of milliseconds.');
      }
      timeoutMs = Math.trunc(parsed);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!positionalSeen) {
      testFilePath = arg;
      positionalSeen = true;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  return { testFilePath, timeoutMs, help };
}

function printUsage() {
  console.log(
    [
      'Usage: node challenge.mjs [path/to/pricing.test.mjs] [--timeout <ms>]',
      '',
      'Runs your actual pricing test file against two isolated disposable copies of pricing.mjs:',
      '  1. Correct pricing copy (control: free shipping at >= $50.00 / 5000 cents)',
      '  2. Defective pricing copy (boundary defect: strict > $50.00 / 5000 cents)',
      '',
      'Your original pricing.mjs and pricing.test.mjs files are never modified.',
      'Exit code 0 means the test passed on the correct copy and failed an assertion on the defective copy.',
      'Exit code 1 means the defect was not caught or the run could not prove detection.',
    ].join('\n')
  );
}

function isSameFilePath(a, b) {
  const normA = resolve(a);
  const normB = resolve(b);
  return process.platform === 'win32'
    ? normA.toLowerCase() === normB.toLowerCase()
    : normA === normB;
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  isSameFilePath(process.argv[1], SCRIPT_PATH);

if (isDirectRun) {
  try {
    const options = parseCliArgs(process.argv.slice(2));
    if (options.help) {
      printUsage();
      process.exit(0);
    }
    const result = runChallenge({
      testFilePath: options.testFilePath,
      timeoutMs: options.timeoutMs,
    });
    console.log(formatChallengeReport(result));
    process.exit(result.detected ? 0 : 1);
  } catch (err) {
    console.error(`Storefront Pricing Challenge error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
