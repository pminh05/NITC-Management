import assert from 'node:assert/strict';
import test from 'node:test';
import { pagePath, readPage } from '../src/app/navigation';

test('a shared board link restores its Vietnamese department and status', () => {
  const page = readPage(new URL('https://example.test/tasks/?department=H%E1%BB%8Dc+thu%E1%BA%ADt&status=pending_approval'));
  assert.deepEqual(page, { view: 'board', department: 'Học thuật', status: 'pending_approval' });
  assert.equal(pagePath(page.view, page.department, page.status), '/tasks?department=H%E1%BB%8Dc+thu%E1%BA%ADt&status=pending_approval');
});

test('opening a meetings link waits for the authenticated role', () => {
  const url = new URL('https://example.test/meetings');
  assert.equal(readPage(url).view, 'meetings');
  assert.equal(readPage(url, true).view, 'meetings');
  assert.equal(readPage(url, false).view, 'overview');
});

test('invalid status filters and unknown paths have a working default', () => {
  const board = readPage(new URL('https://example.test/tasks?status=unknown'));
  assert.equal(board.status, 'all');
  assert.equal(pagePath(board.view, board.department, board.status), '/tasks');
  assert.equal(readPage(new URL('https://example.test/unknown')).view, 'overview');
});
