#!/usr/bin/env node
/**
 * Storefront pricing test challenge runner (S04–S05).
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

function findStderrErrorLine(stderr, pattern) {
  return stderr
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => pattern.test(line));
}

function summarizeErrorDetail(run, { childTimedOut = false } = {}) {
  if (run.status === 'timeout') {
    if (childTimedOut) {
      return `Timed out after ${run.timeoutMs} ms`;
    }
    const timeoutFailure = run.nonAssertionFailures.find(
      (failure) => failure.failureType === 'testTimeoutFailure'
    );
    if (timeoutFailure) {
      const firstLine =
        timeoutFailure.error.split('\n').find((line) => line.trim()) || 'test timed out';
      return `${timeoutFailure.title} (${firstLine})`;
    }
    return `Timed out after ${run.timeoutMs} ms`;
  }

  if (run.status === 'syntax-error') {
    const syntaxLine = findStderrErrorLine(run.stderr, /^SyntaxError:/);
    if (syntaxLine) {
      return syntaxLine;
    }
    const fallback = findStderrErrorLine(run.stderr, /\S/);
    return fallback || 'Syntax error while loading test file';
  }

  if (run.status === 'zero-tests') {
    if (run.counts.skipped > 0 || run.counts.todo > 0) {
      const parts = [];
      if (run.counts.skipped > 0) {
        parts.push(`${run.counts.skipped} skipped`);
      }
      if (run.counts.todo > 0) {
        parts.push(`${run.counts.todo} todo`);
      }
      return `0 tests executed (${parts.join(', ')})`;
    }
    return 'No tests were executed by node:test';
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
  const stderrLine = findStderrErrorLine(
    run.stderr,
    /^(?:SyntaxError|ReferenceError|TypeError|RangeError|URIError|EvalError|AssertionError(?:\s+\[[A-Z0-9_]+\])?|Error(?:\s+\[[A-Z0-9_]+\])?|ERR_[A-Z0-9_]+):/
  );
  if (stderrLine) {
    return stderrLine;
  }
  const fallbackStderr = findStderrErrorLine(run.stderr, /\S/);
  if (fallbackStderr) {
    return fallbackStderr;
  }
  if (run.counts.cancelled > 0) {
    return `${run.counts.cancelled} test(s) cancelled`;
  }
  if (run.signal) {
    return `Process terminated by signal ${run.signal}`;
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
  const childTimedOut = child.error?.code === 'ETIMEDOUT';
  const testTimedOut = parsed.nonAssertionFailures.some(
    (failure) => failure.failureType === 'testTimeoutFailure'
  );
  const timedOut = childTimedOut || testTimedOut;
  const spawnError = child.error && !childTimedOut ? child.error.message : null;
  const exitCode = child.status;
  const signal = child.signal || null;
  const stdout = child.stdout || '';
  const stderr = child.stderr || '';

  const isSyntaxError =
    !timedOut &&
    !spawnError &&
    signal === null &&
    exitCode !== 0 &&
    !parsed.hasSummary &&
    /^\s*SyntaxError:/m.test(stderr.replace(/\r\n?/g, '\n'));

  const isZeroTests =
    !timedOut &&
    !spawnError &&
    signal === null &&
    exitCode === 0 &&
    parsed.nonAssertionFailures.length === 0 &&
    parsed.counts.cancelled === 0 &&
    (!parsed.hasSummary ||
      parsed.counts.tests === 0 ||
      (parsed.counts.pass === 0 && parsed.counts.fail === 0));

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

  const status = timedOut
    ? 'timeout'
    : isSyntaxError
      ? 'syntax-error'
      : isZeroTests
        ? 'zero-tests'
        : isCleanPass
          ? 'passed'
          : isAssertionFailure
            ? 'assertion-failed'
            : 'runtime-error';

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

  if (status !== 'passed' && status !== 'assertion-failed') {
    result.detail = summarizeErrorDetail(result, { childTimedOut });
  }

  return result;
}

function hasMixedFailure(run) {
  return (
    run.assertionFailures.length > 0 &&
    (run.nonAssertionFailures.length > 0 || run.counts.cancelled > 0 || run.timedOut)
  );
}

function classifyChallengeOutcome(correct, defective) {
  if (correct.status === 'passed' && defective.status === 'assertion-failed') {
    return {
      outcome: 'detected',
      detected: true,
      summary: 'DEFECT CAUGHT',
      guidance:
        'Your test file passed on the correct pricing copy and failed an assertion only on the defective copy. Keep these boundary checks as your regression suite.',
    };
  }

  if (correct.status === 'passed' && defective.status === 'passed') {
    return {
      outcome: 'not-detected',
      detected: false,
      summary: 'DEFECT NOT CAUGHT',
      guidance:
        'Your test file passed on both the correct copy and the defective copy. Next step: add a boundary assertion at $50.00 (5000 cents) expecting shipping 0 and total 5000, then run node challenge.mjs again.',
    };
  }

  if (correct.status === 'syntax-error' || defective.status === 'syntax-error') {
    return {
      outcome: 'syntax-error',
      detected: false,
      summary: 'SYNTAX ERROR — NOT PROOF OF DETECTION',
      guidance:
        'Node could not parse or link your test file before running tests. Next step: fix the syntax or import error shown in Details, run node --test pricing.test.mjs until the file loads cleanly, then rerun node challenge.mjs.',
    };
  }

  if (correct.status === 'timeout' || defective.status === 'timeout') {
    const mixed = hasMixedFailure(correct) || hasMixedFailure(defective);
    return {
      outcome: 'timeout',
      detected: false,
      summary: 'TIMED OUT — NOT PROOF OF DETECTION',
      guidance: mixed
        ? 'A test timed out alongside a failing assertion, so this run cannot count as a clean detection. Next step: fix the hang or slow async wait shown in Details so every test finishes cleanly, verify node --test pricing.test.mjs completes quickly, then rerun node challenge.mjs.'
        : 'A test run did not finish before the time limit, so a timeout cannot prove defect detection. Next step: check for infinite loops, unclosed handles, or promises that never resolve (or raise --timeout if needed), confirm node --test pricing.test.mjs finishes quickly, then rerun node challenge.mjs.',
    };
  }

  if (correct.status === 'runtime-error' || defective.status === 'runtime-error') {
    const mixed = hasMixedFailure(correct) || hasMixedFailure(defective);
    return {
      outcome: 'runtime-error',
      detected: false,
      summary: 'RUNTIME ERROR — NOT PROOF OF DETECTION',
      guidance: mixed
        ? 'A runtime error occurred alongside a failing assertion, so this run cannot count as a clean detection. Next step: fix the non-assertion error shown in Details (such as a bad import, typo, hook failure, or thrown exception) so only real assertions fail, then rerun node challenge.mjs.'
        : 'A runtime error interrupted the test run, and crashes do not prove defect detection. Next step: fix the error shown in Details (such as an undefined name, wrong import path, or hook failure), confirm node --test pricing.test.mjs runs without crashes, then rerun node challenge.mjs.',
    };
  }

  if (correct.status === 'zero-tests' || defective.status === 'zero-tests') {
    const skippedOnly =
      correct.counts.skipped > 0 ||
      correct.counts.todo > 0 ||
      defective.counts.skipped > 0 ||
      defective.counts.todo > 0;
    return {
      outcome: 'zero-tests',
      detected: false,
      summary: 'ZERO TESTS EXECUTED — NOT PROOF OF DETECTION',
      guidance: skippedOnly
        ? 'Zero tests actually ran because every test was skipped or marked todo, so nothing checked the pricing rule. Next step: remove .skip or .todo (or add an active test() with a $50.00 / 5000-cent assertion) and rerun node challenge.mjs.'
        : 'Zero tests were executed by node:test, so nothing checked the pricing rule. Next step: define at least one active node:test test() with an assertion at $50.00 (5000 cents) and rerun node challenge.mjs.',
    };
  }

  if (correct.status === 'assertion-failed') {
    const inverted = defective.status === 'passed';
    return {
      outcome: 'control-failed',
      detected: false,
      summary: 'CONTROL FAILED — NOT PROOF OF DETECTION',
      guidance: inverted
        ? 'Your test failed on the correct pricing copy (control) and passed on the defective copy, which means the assertion expects the buggy behavior. Next step: update your $50.00 (5000 cents) expectation to shipping 0 and total 5000 (free shipping at >= $50.00), then rerun node challenge.mjs.'
        : 'Your test failed on the correct pricing copy (control), so this run cannot prove defect detection. Next step: check the failed assertion(s) under [1/2] against the $50.00 free-shipping rule (orders >= 5000 cents pay 0 shipping; smaller non-empty orders pay 500 cents), make the control pass first, then rerun node challenge.mjs.',
    };
  }

  return {
    outcome: 'runtime-error',
    detected: false,
    summary: 'RUNTIME ERROR — NOT PROOF OF DETECTION',
    guidance:
      'The test run did not finish with a clean pass or assertion failure. Next step: run node --test pricing.test.mjs directly to inspect the failure, fix it, then rerun node challenge.mjs.',
  };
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

  const { outcome, detected, summary, guidance } = classifyChallengeOutcome(correct, defective);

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

function formatCountSummary(counts) {
  const parts = [`${counts.pass} passed`, `${counts.fail} failed`];
  if (counts.skipped > 0) {
    parts.push(`${counts.skipped} skipped`);
  }
  if (counts.todo > 0) {
    parts.push(`${counts.todo} todo`);
  }
  if (counts.cancelled > 0) {
    parts.push(`${counts.cancelled} cancelled`);
  }
  return parts.join(', ');
}

function formatRunLines(indexLabel, run) {
  const lines = [`[${indexLabel}] ${run.label}`];
  const countSummary = formatCountSummary(run.counts);

  if (run.status === 'passed') {
    lines.push(`  Result: PASS (${countSummary})`);
  } else if (run.status === 'assertion-failed') {
    lines.push(`  Result: FAIL (assertion failure; ${countSummary})`);
    lines.push('  Failed assertions:');
    for (const failure of run.assertionFailures) {
      lines.push(`    - ${failure.title} (${failure.name || failure.code || 'AssertionError'})`);
    }
  } else if (run.status === 'syntax-error') {
    lines.push(`  Result: SYNTAX ERROR (exit ${run.exitCode ?? 'null'})`);
    if (run.detail) {
      lines.push(`  Details: ${run.detail}`);
    }
  } else if (run.status === 'zero-tests') {
    const tag = run.hasSummary ? countSummary : '0 tests run';
    lines.push(`  Result: ZERO TESTS EXECUTED (${tag})`);
    if (run.detail) {
      lines.push(`  Details: ${run.detail}`);
    }
  } else if (run.status === 'timeout') {
    const hasPerTestTimeout = run.nonAssertionFailures.some(
      (failure) => failure.failureType === 'testTimeoutFailure'
    );
    const tag = hasPerTestTimeout ? 'test timeout' : `timeout after ${run.timeoutMs} ms`;
    lines.push(`  Result: TIMEOUT (${tag})`);
    if (run.detail) {
      lines.push(`  Details: ${run.detail}`);
    }
  } else {
    const exitTag = run.signal ? `signal ${run.signal}` : `exit ${run.exitCode ?? 'null'}`;
    const runtimeTag = run.hasSummary ? `${exitTag}; ${countSummary}` : exitTag;
    lines.push(`  Result: RUNTIME ERROR (${runtimeTag})`);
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
      'Outcomes:',
      '  - DEFECT CAUGHT (exit 0): control passes and defective copy fails an assertion.',
      '  - DEFECT NOT CAUGHT (exit 1): both copies pass.',
      '  - CONTROL FAILED / SYNTAX ERROR / ZERO TESTS EXECUTED / TIMED OUT / RUNTIME ERROR (exit 1):',
      '    misleading failures that do not prove detection.',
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
