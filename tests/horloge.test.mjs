import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../.github/scripts/horloge.mjs';

const now = Date.parse('2026-12-14T05:23:00Z');
const last = (minutes, status = 'completed', conclusion = 'success') => ({
  created_at: new Date(now - minutes * 60_000).toISOString(), status, conclusion,
});
const settings = {
  now, event: 'workflow_dispatch', rules: [{ type: 'wait_timer', wait_timer: 60 }],
  clocks: [], pages: [last(60)],
};
const verify = (overrides, arm, collect) => {
  const result = plan({ ...settings, ...overrides });
  assert.deepEqual({ arm: result.arm, collect: result.collect }, { arm, collect });
};

test('un push amorce uniquement la minuterie, puisque Pages publie déjà', () => {
  verify({ event: 'push' }, true, false);
});
test('le cycle suivant est indépendant de la réussite de la collecte', () => {
  verify({}, true, true);
  verify({ pages: [last(59, 'completed', 'failure')] }, true, true);
  verify({ pages: [last(2)] }, true, false);
  verify({ pages: [last(2, 'in_progress', null)] }, true, false);
});
test('le cron ne double pas une attente normale et récupère un cycle bloqué', () => {
  const standby = { event: 'schedule', clocks: [last(58, 'waiting', null)] };
  verify(standby, false, false);
  verify({ ...standby, pages: [last(91)] }, false, true);
  verify({ ...standby, clocks: [last(72, 'waiting', null)], pages: [last(72)] }, true, true);
  verify({ event: 'schedule', pages: [last(5)] }, true, false);
});
test('si la règle manque ou ne vaut pas 60 minutes, le cron fonctionne sans réamorçage', () => {
  verify({ rules: [], event: 'schedule' }, false, true);
  verify({ rules: [{ type: 'wait_timer', wait_timer: 1 }] }, false, true);
  verify({ rules: [], event: 'schedule', pages: [last(45)] }, false, false);
});
test('ne double pas une minuterie déjà active ni une publication automatique récente', () => {
  verify({ clocks: [{ ...last(10, 'in_progress', null), timerPending: true }] }, false, false);
  verify({ pages: [{ ...last(30), actor: { login: 'github-actions[bot]' } }] }, true, false);
  verify({ clocks: [last(60, 'in_progress', null)] }, true, true);
});
