import { randomInt } from 'node:crypto';

function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// A bipartite matching finds a valid draw without retrying random permutations.
// The result is randomized, but does not claim uniform sampling of all matchings.
export function drawPairs(ids, exclusions = []) {
  if (ids.length < 3 || new Set(ids).size !== ids.length) {
    throw new Error('Для жеребьёвки нужны минимум три разных участника.');
  }
  const forbidden = new Set(exclusions.flatMap(([a, b]) => [`${a}:${b}`, `${b}:${a}`]));
  const options = new Map(ids.map(id => [id, shuffle(ids.filter(other => other !== id && !forbidden.has(`${id}:${other}`)))]));
  const recipients = new Map();
  function match(giver, visited) {
    for (const receiver of options.get(giver)) {
      if (visited.has(receiver)) continue;
      visited.add(receiver);
      if (!recipients.has(receiver) || match(recipients.get(receiver), visited)) {
        recipients.set(receiver, giver);
        return true;
      }
    }
    return false;
  }
  for (const giver of shuffle(ids)) {
    if (!match(giver, new Set())) throw new Error('С этими исключениями жеребьёвка невозможна. Уберите одно из ограничений.');
  }
  return [...recipients].map(([receiver, giver]) => ({ giver, receiver }));
}
