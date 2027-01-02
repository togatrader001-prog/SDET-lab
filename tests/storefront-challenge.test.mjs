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

test('never labels failing control, syntax errors, arbitrary runtime errors, zero tests, or timeouts as proof of detection', () => {
  withFixtureDir((dir) => {
    // 1. Failing control (asserts the buggy $55.00 total)
    const wrongControlPath = join(dir, 'wrong-control.test.mjs');
    writeFileSync(
      wrongControlPath,
      `import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';
test('expects buggy total', () => {
  assert.equal(quote(5000).total, 5500);
});
`,
      'utf8'
    );
    const wrongControl = runChallenge({ testFilePath: wrongControlPath });
    assert.equal(wrongControl.correct.status, 'assertion-failed');
    assert.equal(wrongControl.defective.status, 'passed');
    assert.equal(wrongControl.detected, false);
    assert.equal(wrongControl.outcome, 'inconclusive');

    // 2. Syntax error
    const syntaxPath = join(dir, 'syntax.test.mjs');
    writeFileSync(syntaxPath, `import test from 'node:test';\ntest('broken', () => {\n`, 'utf8');
    const syntaxResult = runChallenge({ testFilePath: syntaxPath });
    assert.equal(syntaxResult.correct.status, 'error');
    assert.equal(syntaxResult.defective.status, 'error');
    assert.equal(syntaxResult.detected, false);
    assert.equal(syntaxResult.outcome, 'inconclusive');

    // 3. Arbitrary ReferenceError thrown ONLY on the defective copy (while control passes!)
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
    assert.equal(refErrResult.defective.status, 'error');
    assert.equal(refErrResult.defective.nonAssertionFailures.length, 1);
    assert.equal(refErrResult.detected, false);
    assert.equal(refErrResult.outcome, 'inconclusive');

    // 4. Zero tests (empty file and all-skipped file)
    const emptyPath = join(dir, 'empty.test.mjs');
    writeFileSync(emptyPath, '// no tests defined\n', 'utf8');
    const emptyResult = runChallenge({ testFilePath: emptyPath });
    assert.equal(emptyResult.correct.status, 'error');
    assert.equal(emptyResult.defective.status, 'error');
    assert.equal(emptyResult.detected, false);
    assert.equal(emptyResult.outcome, 'inconclusive');

    const skippedPath = join(dir, 'skipped.test.mjs');
    writeFileSync(
      skippedPath,
      `import test from 'node:test';\ntest.skip('not run', () => {});\n`,
      'utf8'
    );
    const skippedResult = runChallenge({ testFilePath: skippedPath });
    assert.equal(skippedResult.correct.status, 'error');
    assert.equal(skippedResult.defective.status, 'error');
    assert.equal(skippedResult.detected, false);
    assert.equal(skippedResult.outcome, 'inconclusive');

    // 5. Timeout triggered ONLY on the defective copy (child runtime is bounded)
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
    assert.equal(timeoutResult.defective.status, 'error');
    assert.equal(timeoutResult.defective.timedOut, true);
    assert.equal(timeoutResult.detected, false);
    assert.equal(timeoutResult.outcome, 'inconclusive');
    assert.ok(elapsed < 4000, `expected bounded child timeout, took ${elapsed} ms`);

    const report = formatChallengeReport(timeoutResult);
    assert.match(report, /NOT PROOF OF DETECTION/);
    assert.match(report, /timeout after 300 ms/);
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

test('challenge command is documented in docs/storefront and README', () => {
  const storefrontReadme = readFileSync(join(STOREFRONT_DIR, 'README.md'), 'utf8');
  const solutionMd = readFileSync(join(STOREFRONT_DIR, 'solution.md'), 'utf8');
  const rootReadme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8');

  assert.match(storefrontReadme, /node challenge\.mjs/);
  assert.match(solutionMd, /node challenge\.mjs/);
  assert.match(rootReadme, /node challenge\.mjs/);
});
