import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_TEST_PATH,
  TEMP_DIR_PREFIX,
  formatChallengeReport,
  runChallenge,
} from '../docs/storefront/challenge.mjs';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TESTS_DIR, '..');
const STOREFRONT_DIR = join(REPO_ROOT, 'docs', 'storefront');
const CHALLENGE_SCRIPT = join(STOREFRONT_DIR, 'challenge.mjs');
const STARTER_PRICING_PATH = join(STOREFRONT_DIR, 'pricing.mjs');
const STARTER_TEST_PATH = join(STOREFRONT_DIR, 'pricing.test.mjs');

function listChallengeTempDirs() {
  return readdirSync(tmpdir()).filter((entry) => entry.startsWith(TEMP_DIR_PREFIX));
}

function withFixtureDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'sdet-s04-fixture-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('weak starter pricing.test.mjs passes both disposable copies and leaves original storefront files unchanged', () => {
  const pricingBefore = readFileSync(STARTER_PRICING_PATH, 'utf8');
  const testBefore = readFileSync(STARTER_TEST_PATH, 'utf8');

  // Verify default path targets the real storefront test
  assert.equal(resolve(DEFAULT_TEST_PATH), resolve(STARTER_TEST_PATH));

  const result = runChallenge();
  assert.equal(result.correct.status, 'passed');
  assert.equal(result.correct.counts.pass, 1);
  assert.equal(result.correct.counts.fail, 0);
  assert.equal(result.defective.status, 'passed');
  assert.equal(result.defective.counts.pass, 1);
  assert.equal(result.defective.counts.fail, 0);
  assert.equal(result.outcome, 'not-detected');
  assert.equal(result.detected, false);

  const report = formatChallengeReport(result, { cwd: STOREFRONT_DIR });
  assert.match(report, /Correct pricing copy \(control/);
  assert.match(report, /Defective pricing copy \(boundary defect/);
  assert.match(report, /DEFECT NOT CAUGHT/);

  // Also verify genuine CLI execution from docs/storefront
  const cli = spawnSync(process.execPath, ['challenge.mjs'], {
    cwd: STOREFRONT_DIR,
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  });
  assert.equal(cli.status, 1);
  assert.equal(cli.stderr, '');
  assert.match(cli.stdout, /\[1\/2\] Correct pricing copy/);
  assert.match(cli.stdout, /\[2\/2\] Defective pricing copy/);
  assert.match(cli.stdout, /Result: PASS \(1 passed, 0 failed\)/);
  assert.match(cli.stdout, /Summary: DEFECT NOT CAUGHT/);

  // Original storefront files MUST remain byte-for-byte unchanged
  assert.equal(readFileSync(STARTER_PRICING_PATH, 'utf8'), pricingBefore);
  assert.equal(readFileSync(STARTER_TEST_PATH, 'utf8'), testBefore);
});

test('boundary regression assertions pass only the correct copy and fail only on the defective copy', () => {
  const pricingBefore = readFileSync(STARTER_PRICING_PATH, 'utf8');
  const testBefore = readFileSync(STARTER_TEST_PATH, 'utf8');

  withFixtureDir((dir) => {
    const boundaryTestPath = join(dir, 'pricing.test.mjs');
    writeFileSync(
      boundaryTestPath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

test('charges $5.00 shipping on a $10.00 order', () => {
  assert.deepEqual(quote(1000), { subtotal: 1000, shipping: 500, total: 1500 });
});

test('charges $5.00 shipping one cent below the $50.00 threshold', () => {
  assert.deepEqual(quote(4999), { subtotal: 4999, shipping: 500, total: 5499 });
});

test('grants free shipping at exactly $50.00', () => {
  assert.deepEqual(quote(5000), { subtotal: 5000, shipping: 0, total: 5000 });
});

test('grants free shipping one cent above the $50.00 threshold', () => {
  assert.deepEqual(quote(5001), { subtotal: 5001, shipping: 0, total: 5001 });
});
`,
      'utf8'
    );

    const result = runChallenge({ testFilePath: boundaryTestPath });
    assert.equal(result.correct.status, 'passed');
    assert.equal(result.correct.counts.pass, 4);
    assert.equal(result.correct.counts.fail, 0);

    assert.equal(result.defective.status, 'assertion-failed');
    assert.equal(result.defective.counts.pass, 3);
    assert.equal(result.defective.counts.fail, 1);
    assert.equal(result.defective.assertionFailures.length, 1);
    assert.equal(result.defective.assertionFailures[0].title, 'grants free shipping at exactly $50.00');
    assert.equal(result.defective.nonAssertionFailures.length, 0);

    assert.equal(result.outcome, 'detected');
    assert.equal(result.detected, true);

    // Genuine CLI invocation returns exit code 0 with both results clearly labeled
    const cli = spawnSync(process.execPath, [CHALLENGE_SCRIPT, boundaryTestPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });
    assert.equal(cli.status, 0);
    assert.equal(cli.stderr, '');
    assert.match(cli.stdout, /\[1\/2\] Correct pricing copy/);
    assert.match(cli.stdout, /Result: PASS \(4 passed, 0 failed\)/);
    assert.match(cli.stdout, /\[2\/2\] Defective pricing copy/);
    assert.match(cli.stdout, /Result: FAIL \(assertion failure; 3 passed, 1 failed\)/);
    assert.match(cli.stdout, /grants free shipping at exactly \$50\.00/);
    assert.match(cli.stdout, /Summary: DEFECT CAUGHT/);
  });

  // Originals in docs/storefront remain untouched
  assert.equal(readFileSync(STARTER_PRICING_PATH, 'utf8'), pricingBefore);
  assert.equal(readFileSync(STARTER_TEST_PATH, 'utf8'), testBefore);
});

test('supports nested describe/it boundary tests', () => {
  withFixtureDir((dir) => {
    const nestedPath = join(dir, 'pricing.test.mjs');
    writeFileSync(
      nestedPath,
      `import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

describe('shipping boundary', () => {
  it('is free at 5000 cents', () => {
    assert.equal(quote(5000).shipping, 0);
  });
});
`,
      'utf8'
    );

    const result = runChallenge({ testFilePath: nestedPath });
    assert.equal(result.correct.status, 'passed');
    assert.equal(result.defective.status, 'assertion-failed');
    assert.equal(result.outcome, 'detected');
    assert.equal(result.detected, true);
  });
});

test('works even after the learner edits their original pricing.mjs and preserves their edited files', () => {
  withFixtureDir((dir) => {
    const editedPricingPath = join(dir, 'pricing.mjs');
    const editedTestPath = join(dir, 'pricing.test.mjs');

    // Simulate a learner who already fixed and heavily customized their local pricing.mjs
    const customPricingContent = `// Learner already fixed and customized this file
export const FREE_SHIPPING_THRESHOLD_CENTS = 5000;
export const STANDARD_SHIPPING_CENTS = 500;
export function quote(subtotalCents) {
  const free = subtotalCents === 0 || subtotalCents >= 5000;
  const shipping = free ? 0 : 500;
  return { subtotal: subtotalCents, shipping, total: subtotalCents + shipping };
}
`;
    const learnerTestContent = `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

test('boundary at $50.00 qualifies for free shipping', () => {
  assert.equal(quote(5000).total, 5000);
});
`;
    writeFileSync(editedPricingPath, customPricingContent, 'utf8');
    writeFileSync(editedTestPath, learnerTestContent, 'utf8');

    const result = runChallenge({ testFilePath: editedTestPath });
    assert.equal(result.correct.status, 'passed');
    assert.equal(result.defective.status, 'assertion-failed');
    assert.equal(result.detected, true);

    // Learner's edited pricing.mjs and pricing.test.mjs are preserved untouched
    assert.equal(readFileSync(editedPricingPath, 'utf8'), customPricingContent);
    assert.equal(readFileSync(editedTestPath, 'utf8'), learnerTestContent);
  });
});

test('classifies a failing correct control separately from genuine detection with actionable guidance', () => {
  withFixtureDir((dir) => {
    // 1. Inverted expectation: asserts the buggy $55.00 total (control fails, defective passes)
    const invertedPath = join(dir, 'wrong-control.test.mjs');
    writeFileSync(
      invertedPath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';
test('expects buggy total at $50.00', () => {
  assert.equal(quote(5000).total, 5500);
});
`,
      'utf8'
    );
    const inverted = runChallenge({ testFilePath: invertedPath });
    assert.equal(inverted.correct.status, 'assertion-failed');
    assert.equal(inverted.defective.status, 'passed');
    assert.equal(inverted.detected, false);
    assert.equal(inverted.outcome, 'control-failed');
    assert.match(inverted.summary, /CONTROL FAILED/);
    assert.match(inverted.guidance, /shipping 0 and total 5000/);

    const cli = spawnSync(process.execPath, [CHALLENGE_SCRIPT, invertedPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });
    assert.equal(cli.status, 1);
    assert.equal(cli.stderr, '');
    assert.match(cli.stdout, /Summary: CONTROL FAILED — NOT PROOF OF DETECTION/);
    assert.match(cli.stdout, /Next step:/);

    // 2. Wrong shared expectation: fails an assertion on both copies
    const bothWrongPath = join(dir, 'both-wrong.test.mjs');
    writeFileSync(
      bothWrongPath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';
test('expects wrong total on $10.00 order', () => {
  assert.equal(quote(1000).total, 999);
});
`,
      'utf8'
    );
    const bothWrong = runChallenge({ testFilePath: bothWrongPath });
    assert.equal(bothWrong.correct.status, 'assertion-failed');
    assert.equal(bothWrong.defective.status, 'assertion-failed');
    assert.equal(bothWrong.detected, false);
    assert.equal(bothWrong.outcome, 'control-failed');
    assert.match(bothWrong.guidance, /make the control pass first/);
  });
});

test('classifies syntax and invalid-export errors separately with actionable guidance', () => {
  withFixtureDir((dir) => {
    const syntaxPath = join(dir, 'syntax.test.mjs');
    writeFileSync(syntaxPath, `import test from 'node:test';\ntest('broken', () => {\n`, 'utf8');
    const syntaxResult = runChallenge({ testFilePath: syntaxPath });
    assert.equal(syntaxResult.correct.status, 'syntax-error');
    assert.equal(syntaxResult.defective.status, 'syntax-error');
    assert.equal(syntaxResult.detected, false);
    assert.equal(syntaxResult.outcome, 'syntax-error');
    assert.match(syntaxResult.summary, /SYNTAX ERROR/);
    assert.match(syntaxResult.correct.detail, /^SyntaxError:/);
    assert.match(syntaxResult.guidance, /fix the syntax or import error/i);

    const report = formatChallengeReport(syntaxResult);
    assert.match(report, /Result: SYNTAX ERROR/);
    assert.match(report, /Summary: SYNTAX ERROR — NOT PROOF OF DETECTION/);

    const badExportPath = join(dir, 'bad-export.test.mjs');
    writeFileSync(
      badExportPath,
      `import test from 'node:test';
import { nonExistentExport } from './pricing.mjs';
test('calls missing export', () => {
  nonExistentExport();
});
`,
      'utf8'
    );
    const badExport = runChallenge({ testFilePath: badExportPath });
    assert.equal(badExport.correct.status, 'syntax-error');
    assert.equal(badExport.defective.status, 'syntax-error');
    assert.equal(badExport.detected, false);
    assert.equal(badExport.outcome, 'syntax-error');
    assert.match(badExport.correct.detail, /SyntaxError:.*nonExistentExport/);
  });
});

test('classifies zero executed tests including empty, unregistered, skipped-only, and todo-only files', () => {
  withFixtureDir((dir) => {
    // 1. Empty file
    const emptyPath = join(dir, 'empty.test.mjs');
    writeFileSync(emptyPath, '// no tests defined\n', 'utf8');
    const emptyResult = runChallenge({ testFilePath: emptyPath });
    assert.equal(emptyResult.correct.status, 'zero-tests');
    assert.equal(emptyResult.defective.status, 'zero-tests');
    assert.equal(emptyResult.detected, false);
    assert.equal(emptyResult.outcome, 'zero-tests');
    assert.match(emptyResult.summary, /ZERO TESTS EXECUTED/);
    assert.match(emptyResult.guidance, /define at least one active node:test/i);

    // 2. Imports node:test without registering any tests
    const noTestsPath = join(dir, 'no-tests.test.mjs');
    writeFileSync(noTestsPath, `import test from 'node:test';\n`, 'utf8');
    const noTestsResult = runChallenge({ testFilePath: noTestsPath });
    assert.equal(noTestsResult.correct.status, 'zero-tests');
    assert.equal(noTestsResult.defective.status, 'zero-tests');
    assert.equal(noTestsResult.detected, false);
    assert.equal(noTestsResult.outcome, 'zero-tests');

    // 3. Skipped-only tests
    const skippedPath = join(dir, 'skipped.test.mjs');
    writeFileSync(
      skippedPath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';
test.skip('boundary at $50.00', () => {
  assert.equal(quote(5000).total, 5000);
});
`,
      'utf8'
    );
    const skippedResult = runChallenge({ testFilePath: skippedPath });
    assert.equal(skippedResult.correct.status, 'zero-tests');
    assert.equal(skippedResult.defective.status, 'zero-tests');
    assert.equal(skippedResult.correct.counts.skipped, 1);
    assert.equal(skippedResult.detected, false);
    assert.equal(skippedResult.outcome, 'zero-tests');
    assert.match(skippedResult.correct.detail, /0 tests executed \(1 skipped\)/);
    assert.match(skippedResult.guidance, /remove \.skip or \.todo/i);

    const skippedReport = formatChallengeReport(skippedResult);
    assert.match(skippedReport, /Result: ZERO TESTS EXECUTED \(0 passed, 0 failed, 1 skipped\)/);
    assert.match(skippedReport, /Summary: ZERO TESTS EXECUTED — NOT PROOF OF DETECTION/);

    // 4. Todo-only tests
    const todoPath = join(dir, 'todo.test.mjs');
    writeFileSync(todoPath, `import test from 'node:test';\ntest.todo('check $50.00 boundary');\n`, 'utf8');
    const todoResult = runChallenge({ testFilePath: todoPath });
    assert.equal(todoResult.correct.status, 'zero-tests');
    assert.equal(todoResult.defective.status, 'zero-tests');
    assert.equal(todoResult.correct.counts.todo, 1);
    assert.equal(todoResult.detected, false);
    assert.equal(todoResult.outcome, 'zero-tests');
    assert.match(todoResult.guidance, /remove \.skip or \.todo/i);
  });
});

test('classifies child-process timeouts and node:test per-test timeouts separately from detection', () => {
  withFixtureDir((dir) => {
    // 1. Child process timeout triggered ONLY on the defective copy
    const hangPath = join(dir, 'hang-on-defect.test.mjs');
    writeFileSync(
      hangPath,
      `import test from 'node:test';
import { quote } from './pricing.mjs';
test('hangs only on defective', () => {
  if (quote(5000).shipping > 0) {
    while (true) {}
  }
});
`,
      'utf8'
    );
    const t0 = Date.now();
    const timeoutResult = runChallenge({ testFilePath: hangPath, timeoutMs: 300 });
    const elapsed = Date.now() - t0;
    assert.equal(timeoutResult.correct.status, 'passed');
    assert.equal(timeoutResult.defective.status, 'timeout');
    assert.equal(timeoutResult.defective.timedOut, true);
    assert.equal(timeoutResult.detected, false);
    assert.equal(timeoutResult.outcome, 'timeout');
    assert.match(timeoutResult.summary, /TIMED OUT/);
    assert.match(timeoutResult.guidance, /infinite loops|promises/i);
    assert.ok(elapsed < 4000, `expected bounded child timeout, took ${elapsed} ms`);

    const report = formatChallengeReport(timeoutResult);
    assert.match(report, /Result: TIMEOUT \(timeout after 300 ms\)/);
    assert.match(report, /Summary: TIMED OUT — NOT PROOF OF DETECTION/);

    // 2. Per-test node:test timeout triggered ONLY on the defective copy
    const testTimeoutPath = join(dir, 'per-test-timeout.test.mjs');
    writeFileSync(
      testTimeoutPath,
      `import test from 'node:test';
import { quote } from './pricing.mjs';
test('slow async wait on defective', { timeout: 60 }, async () => {
  if (quote(5000).shipping > 0) {
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
});
`,
      'utf8'
    );
    const testTimeoutResult = runChallenge({ testFilePath: testTimeoutPath, timeoutMs: 3000 });
    assert.equal(testTimeoutResult.correct.status, 'passed');
    assert.equal(testTimeoutResult.defective.status, 'timeout');
    assert.equal(testTimeoutResult.defective.timedOut, true);
    assert.equal(testTimeoutResult.detected, false);
    assert.equal(testTimeoutResult.outcome, 'timeout');
    assert.match(testTimeoutResult.defective.detail, /slow async wait on defective/);
  });
});

test('classifies runtime errors separately from assertion failures and syntax errors', () => {
  withFixtureDir((dir) => {
    // 1. In-test ReferenceError thrown ONLY on the defective copy (while control passes)
    const refErrPath = join(dir, 'ref-err-on-defect.test.mjs');
    writeFileSync(
      refErrPath,
      `import test from 'node:test';
import { quote } from './pricing.mjs';
test('crashes only on defective', () => {
  if (quote(5000).shipping > 0) {
    nonExistentHelper();
  }
});
`,
      'utf8'
    );
    const refErrResult = runChallenge({ testFilePath: refErrPath });
    assert.equal(refErrResult.correct.status, 'passed');
    assert.equal(refErrResult.defective.status, 'runtime-error');
    assert.equal(refErrResult.defective.nonAssertionFailures.length, 1);
    assert.equal(refErrResult.detected, false);
    assert.equal(refErrResult.outcome, 'runtime-error');
    assert.match(refErrResult.summary, /RUNTIME ERROR/);
    assert.match(refErrResult.defective.detail, /ReferenceError/);
    assert.match(refErrResult.guidance, /Next step:/);

    const refReport = formatChallengeReport(refErrResult);
    assert.match(refReport, /Result: RUNTIME ERROR/);
    assert.match(refReport, /Summary: RUNTIME ERROR — NOT PROOF OF DETECTION/);

    // 2. Missing module import (ERR_MODULE_NOT_FOUND)
    const missingImportPath = join(dir, 'missing-import.test.mjs');
    writeFileSync(
      missingImportPath,
      `import test from 'node:test';
import { quote } from './does-not-exist.mjs';
test('uses missing module', () => {
  quote(5000);
});
`,
      'utf8'
    );
    const missingImport = runChallenge({ testFilePath: missingImportPath });
    assert.equal(missingImport.correct.status, 'runtime-error');
    assert.equal(missingImport.defective.status, 'runtime-error');
    assert.equal(missingImport.detected, false);
    assert.equal(missingImport.outcome, 'runtime-error');
    assert.match(missingImport.correct.detail, /ERR_MODULE_NOT_FOUND/);

    // 3. Top-level runtime error before tests execute
    const topLevelPath = join(dir, 'top-level-crash.test.mjs');
    writeFileSync(
      topLevelPath,
      `import test from 'node:test';
undefinedSetupHelper();
test('never reached', () => {});
`,
      'utf8'
    );
    const topLevel = runChallenge({ testFilePath: topLevelPath });
    assert.equal(topLevel.correct.status, 'runtime-error');
    assert.equal(topLevel.defective.status, 'runtime-error');
    assert.equal(topLevel.detected, false);
    assert.equal(topLevel.outcome, 'runtime-error');
    assert.match(topLevel.correct.detail, /ReferenceError:/);
  });
});

test('ensures mixed errors alongside a boundary assertion failure cannot earn detection', () => {
  withFixtureDir((dir) => {
    // 1. Real boundary assertion failure + runtime ReferenceError on the defective copy
    const mixedRuntimePath = join(dir, 'mixed-runtime.test.mjs');
    writeFileSync(
      mixedRuntimePath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

test('grants free shipping at exactly $50.00', () => {
  assert.equal(quote(5000).shipping, 0);
});

test('secondary check crashes on defective copy', () => {
  if (quote(5000).shipping > 0) {
    explodeOnDefect();
  }
});
`,
      'utf8'
    );
    const mixedRuntime = runChallenge({ testFilePath: mixedRuntimePath });
    assert.equal(mixedRuntime.correct.status, 'passed');
    assert.equal(mixedRuntime.defective.status, 'runtime-error');
    assert.equal(mixedRuntime.defective.assertionFailures.length, 1);
    assert.equal(mixedRuntime.defective.nonAssertionFailures.length, 1);
    assert.equal(mixedRuntime.detected, false);
    assert.equal(mixedRuntime.outcome, 'runtime-error');
    assert.match(mixedRuntime.guidance, /alongside a failing assertion/i);

    const cli = spawnSync(process.execPath, [CHALLENGE_SCRIPT, mixedRuntimePath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });
    assert.equal(cli.status, 1);
    assert.match(cli.stdout, /Summary: RUNTIME ERROR — NOT PROOF OF DETECTION/);

    // 2. Real boundary assertion failure + per-test timeout on the defective copy
    const mixedTimeoutPath = join(dir, 'mixed-timeout.test.mjs');
    writeFileSync(
      mixedTimeoutPath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

test('grants free shipping at exactly $50.00', () => {
  assert.equal(quote(5000).shipping, 0);
});

test('slow check times out on defective copy', { timeout: 60 }, async () => {
  if (quote(5000).shipping > 0) {
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
});
`,
      'utf8'
    );
    const mixedTimeout = runChallenge({ testFilePath: mixedTimeoutPath, timeoutMs: 3000 });
    assert.equal(mixedTimeout.correct.status, 'passed');
    assert.equal(mixedTimeout.defective.status, 'timeout');
    assert.equal(mixedTimeout.detected, false);
    assert.equal(mixedTimeout.outcome, 'timeout');
    assert.match(mixedTimeout.guidance, /alongside a failing assertion/i);

    // 3. Real boundary assertion failure + failing after() hook on the defective copy
    const mixedHookPath = join(dir, 'mixed-hook.test.mjs');
    writeFileSync(
      mixedHookPath,
      `import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

after(() => {
  if (quote(5000).shipping > 0) {
    throw new Error('cleanup crash');
  }
});

test('grants free shipping at exactly $50.00', () => {
  assert.equal(quote(5000).shipping, 0);
});
`,
      'utf8'
    );
    const mixedHook = runChallenge({ testFilePath: mixedHookPath });
    assert.equal(mixedHook.correct.status, 'passed');
    assert.equal(mixedHook.defective.status, 'runtime-error');
    assert.equal(mixedHook.detected, false);
    assert.equal(mixedHook.outcome, 'runtime-error');
  });
});

test('cleans up only its own disposable temp directories and leaves unrelated temp directories untouched', () => {
  const unrelatedDir = mkdtempSync(join(tmpdir(), `${TEMP_DIR_PREFIX}unrelated-`));
  const markerFile = join(unrelatedDir, 'keep.txt');
  writeFileSync(markerFile, 'do not delete', 'utf8');

  try {
    const beforeDirs = new Set(listChallengeTempDirs());
    assert.ok(beforeDirs.has(unrelatedDir.slice(tmpdir().length + 1)));

    // Run across both starter pass and timeout failure
    runChallenge();
    withFixtureDir((dir) => {
      const hangPath = join(dir, 'hang.test.mjs');
      writeFileSync(hangPath, `import test from 'node:test';\ntest('hang', () => { while (true) {} });\n`, 'utf8');
      runChallenge({ testFilePath: hangPath, timeoutMs: 250 });
    });

    const afterDirs = new Set(listChallengeTempDirs());
    assert.deepEqual([...afterDirs].sort(), [...beforeDirs].sort());
    assert.equal(existsSync(markerFile), true);
    assert.equal(readFileSync(markerFile, 'utf8'), 'do not delete');
  } finally {
    rmSync(unrelatedDir, { recursive: true, force: true });
  }
});

test('reports a clear error and non-zero exit code when the target test file does not exist', () => {
  const missingPath = join(tmpdir(), 'sdet-s04-definitely-missing.test.mjs');
  const cli = spawnSync(process.execPath, [CHALLENGE_SCRIPT, missingPath], {
    cwd: STOREFRONT_DIR,
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true,
  });
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /Test file not found/);
});

test('challenge command and diagnostic outcomes are documented in docs/storefront and README', () => {
  const storefrontReadme = readFileSync(join(STOREFRONT_DIR, 'README.md'), 'utf8');
  const solutionMd = readFileSync(join(STOREFRONT_DIR, 'solution.md'), 'utf8');
  const rootReadme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8');

  assert.match(storefrontReadme, /node challenge\.mjs/);
  assert.match(storefrontReadme, /CONTROL FAILED/);
  assert.match(storefrontReadme, /SYNTAX ERROR/);
  assert.match(storefrontReadme, /ZERO TESTS EXECUTED/);
  assert.match(storefrontReadme, /TIMED OUT/);
  assert.match(storefrontReadme, /RUNTIME ERROR/);
  assert.match(solutionMd, /node challenge\.mjs/);
  assert.match(solutionMd, /CONTROL FAILED/);
  assert.match(rootReadme, /node challenge\.mjs/);
});
