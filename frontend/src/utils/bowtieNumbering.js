/**
 * Computes consistent HAZOP-style hierarchical unique numbers for every Bow-Tie element:
 *  - Left wing Threats: T1, T2, T3...
 *  - Left wing Preventive Barriers (PB): PB1.1, PB1.2, PB2.1...
 *  - Right wing Consequences: C1, C2, C3...
 *  - Right wing Mitigative Barriers (MB): MB1.1, MB1.2, MB2.1...
 */
export function buildBowTieNumberMaps(barriers = []) {
  const byBarrierId = new Map();

  const processSide = (list, defaultGroupName, groupPrefix, barrierPrefix) => {
    const namedGroups = new Map();
    const unNamed = [];

    list.forEach((b) => {
      const name = b.threat_or_consequence_name && b.threat_or_consequence_name.trim()
        ? b.threat_or_consequence_name.trim()
        : null;
      if (name) {
        if (!namedGroups.has(name)) namedGroups.set(name, []);
        namedGroups.get(name).push(b);
      } else {
        unNamed.push(b);
      }
    });

    const branchList = [];
    let groupIdx = 0;

    namedGroups.forEach((items, name) => {
      groupIdx += 1;
      const branchNo = `${groupPrefix}${groupIdx}`;
      branchList.push({ branchNo, name, items });
      items.forEach((b, bIdx) => {
        const barrierNo = `${barrierPrefix}${groupIdx}.${bIdx + 1}`;
        byBarrierId.set(String(b._id), {
          branchNo,
          barrierNo,
          branchName: name
        });
      });
    });

    for (let i = 0; i < unNamed.length; i += 5) {
      groupIdx += 1;
      const curGroupIdx = groupIdx;
      const branchNo = `${groupPrefix}${curGroupIdx}`;
      const name = `${defaultGroupName} ${curGroupIdx}`;
      const slice = unNamed.slice(i, i + 5);
      branchList.push({ branchNo, name, items: slice });
      slice.forEach((b, bIdx) => {
        const barrierNo = `${barrierPrefix}${curGroupIdx}.${bIdx + 1}`;
        byBarrierId.set(String(b._id), {
          branchNo,
          barrierNo,
          branchName: name
        });
      });
    }

    return branchList;
  };

  const causeList = (barriers || []).filter((b) => b.barrier_type === 'cause');
  const consList = (barriers || []).filter((b) => b.barrier_type === 'consequence');

  const threatBranches = processSide(causeList, 'Threat', 'T', 'PB');
  const consBranches = processSide(consList, 'Consequence', 'C', 'MB');

  return {
    byBarrierId,
    threatBranches,
    consBranches
  };
}
