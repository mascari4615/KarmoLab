import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { championsOf, joinPerson, leavePerson, renamePerson, type Person } from './people.ts';

const ids = (people: Person[]) => people.map((p) => p.members.join(''));

describe('사람 묶음', () => {
  it('묶기, 옮기기, 빼기. 멤버는 한 묶음에만, 하나 남은 묶음은 없어짐', () => {
    let p = joinPerson([], 'b', { pid: 'a', name: '가' }, '1');
    assert.deepEqual(p, [{ id: '1', name: '가', members: ['a', 'b'] }]);
    p = joinPerson(p, 'd', { pid: 'c', name: '다' }, '2');
    p = joinPerson(p, 'e', { pid: 'a', name: '가' }, '3');
    assert.deepEqual(ids(p), ['abe', 'cd']);
    assert.deepEqual(ids(joinPerson(p, 'd', { pid: 'a', name: '가' }, '4')), ['abed']);
    assert.deepEqual(ids(joinPerson(p, 'c', { pid: 'x', name: '엑' }, '5')), ['abe', 'xc']);
    assert.deepEqual(joinPerson(p, 'b', { pid: 'a', name: '가' }, '6'), p);
    assert.deepEqual(joinPerson(p, 'a', { pid: 'a', name: '가' }, '7'), p);
    assert.deepEqual(ids(leavePerson(p, 'c')), ['abe']);
  });
  it('이름: 20자, 제어 문자 제거, 빈 이름과 없는 묶음은 거절', () => {
    const p = joinPerson([], 'b', { pid: 'a', name: '가' }, '1');
    assert.equal(renamePerson(p, 'b', ` 철${String.fromCodePoint(0x202e)}수 `)![0]!.name, '철수');
    assert.equal(renamePerson(p, 'b', 'x'.repeat(40))![0]!.name.length, 20);
    assert.equal(renamePerson(p, 'b', '  '), null);
    assert.equal(renamePerson(p, 'z', '철수'), null);
  });
  it('챔피언 이름: 자기 자신, 중복, 모양이 다른 값은 뺌', () => {
    const json = { union_champion: [{ champion_name: '나', champion_class: '비숍' }, { champion_name: '가', champion_class: '메카닉' }, { champion_name: '나', champion_class: '비숍' }, null, { champion_name: 3 }] };
    assert.deepEqual(championsOf(json, '가'), [{ name: '나', cls: '비숍' }]);
    assert.deepEqual(championsOf(null, '가'), []);
  });
});
