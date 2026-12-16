import { sortNodes, sortStudyScenarios, buildStudyRecommendationRegistry, buildStudySafeguardRegistry, buildLopaRecommendationRegistry } from './recommendationUtils';

describe('sortNodes & sortStudyScenarios', () => {
  test('sorts nodes 1..26 numerically when order is uniform (e.g., imported nodes with order: 0)', () => {
    const scrambledInput = [
      '1', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19',
      '2', '20', '21', '22', '23', '24', '25', '26', '3', '4', '5', '6', '7', '8', '9'
    ].map((num) => ({ _id: `n_${num}`, nodeNumber: num, order: 0, description: `Node ${num}` }));

    const sorted = sortNodes(scrambledInput);
    expect(sorted.map((n) => n.nodeNumber)).toEqual(
      Array.from({ length: 26 }, (_, i) => String(i + 1))
    );
  });

  test('respects explicit order field over nodeNumber when order differs', () => {
    const nodes = [
      { _id: 'a', nodeNumber: '10', order: 0 },
      { _id: 'b', nodeNumber: '2', order: 1 },
      { _id: 'c', nodeNumber: '1', order: 2 }
    ];
    expect(sortNodes(nodes).map((n) => n._id)).toEqual(['a', 'b', 'c']);
  });

  test('sortStudyScenarios preserves node 1..26 sequence and worksheet deviation order', () => {
    const nodes = Array.from({ length: 12 }, (_, i) => ({
      _id: `node_${i + 1}`,
      nodeNumber: String(i + 1),
      order: 0,
      description: `Node ${i + 1}`
    }));

    const scenarios = [
      { _id: 's_10_1', nodeId: { _id: 'node_10', description: 'Node 10' }, deviationId: { _id: 'dev_z' }, causeId: { _id: 'c1' }, order: 1, additionalProtection: 'Rec 10' },
      { _id: 's_2_1', nodeId: { _id: 'node_2', description: 'Node 2' }, deviationId: { _id: 'dev_z' }, causeId: { _id: 'c2' }, order: 1, additionalProtection: 'Rec 2a' },
      { _id: 's_2_2', nodeId: { _id: 'node_2', description: 'Node 2' }, deviationId: { _id: 'dev_a' }, causeId: { _id: 'c1' }, order: 2, additionalProtection: 'Rec 2b' },
      { _id: 's_1_1', nodeId: { _id: 'node_1', description: 'Node 1' }, deviationId: { _id: 'dev_1' }, causeId: { _id: 'c1' }, order: 1, additionalProtection: 'Rec 1' }
    ];

    const sorted = sortStudyScenarios(scenarios, nodes);
    expect(sorted.map((s) => s._id)).toEqual(['s_1_1', 's_2_1', 's_2_2', 's_10_1']);

    const { uniqueRecommendations } = buildStudyRecommendationRegistry(sorted);
    expect(uniqueRecommendations.map((r) => `${r.displayRecNo}:${r.additionalProtection}`)).toEqual([
      'R1:Rec 1',
      'R2:Rec 2a',
      'R3:Rec 2b',
      'R4:Rec 10'
    ]);
  });

  test('buildStudySafeguardRegistry assigns deterministic SG1, SG2 numbering and deduplicates identical safeguards', () => {
    const scenarios = [
      { _id: 's1', nodeId: { _id: 'n1', description: 'Node 1' }, presentProtection: 'PSV-101' },
      { _id: 's2', nodeId: { _id: 'n1', description: 'Node 1' }, presentProtection: '  psv-101 ' },
      { _id: 's3', nodeId: { _id: 'n2', description: 'Node 2' }, presentProtection: 'PAH-102' },
      { _id: 's4', nodeId: { _id: 'n2', description: 'Node 2' }, presentProtection: '' }
    ];
    const { safeguardNumberMap, uniqueSafeguards, nextSafeNo } = buildStudySafeguardRegistry(scenarios);
    expect(safeguardNumberMap).toEqual({ s1: 'SG1', s2: 'SG1', s3: 'SG2' });
    expect(uniqueSafeguards.map((sg) => `${sg.displaySafeNo}:${sg.presentProtection}`)).toEqual([
      'SG1:PSV-101',
      'SG2:PAH-102'
    ]);
    expect(nextSafeNo).toBe('SG3');
  });

  test('buildLopaRecommendationRegistry assigns deterministic LR1, LR2 numbering in study scenario order', () => {
    const nodes = [
      { _id: 'n1', nodeNumber: '1', order: 0 },
      { _id: 'n2', nodeNumber: '2', order: 1 }
    ];
    const lopaScenarios = [
      { _id: 's2', nodeId: { _id: 'n2' }, deviationId: { _id: 'd1' }, causeId: { _id: 'c1' }, order: 1, lopaData: { recommendations: [{ description: 'Add SIF-201', credit: 0.1 }] } },
      { _id: 's1', nodeId: { _id: 'n1' }, deviationId: { _id: 'd1' }, causeId: { _id: 'c1' }, order: 1, lopaData: { recommendations: [{ description: '', credit: 1 }, { description: 'Add PSV-101', credit: 0.01 }] } }
    ];
    const { lopaRecNumberMap, nextLopaRecNo } = buildLopaRecommendationRegistry(lopaScenarios, nodes);
    expect(lopaRecNumberMap.get('s1:1')).toBe('LR1');
    expect(lopaRecNumberMap.get('s1:0')).toBeUndefined();
    expect(lopaRecNumberMap.get('s2:0')).toBe('LR2');
    expect(nextLopaRecNo).toBe('LR3');
  });
});
