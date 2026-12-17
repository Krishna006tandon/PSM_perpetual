import { parsePhaImportFile } from './phaExcelImport';

const SAMPLE_HTML_XLS = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Unloading of Methanol</x:Name></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml>
</head>
<body>
  <h2>HAZOP WORKSHEET - CMS Plant HAZOP Study</h2>
  <p>Project: CMS Plant HAZOP  | Facility: Shreas | Plant/Unit: CMS Plant | Date: 16/12/2026</p>
  <table border="1">
    <thead>
      <tr>
        <th rowspan="2">SR.</th>
        <th rowspan="2">DEVIATION</th>
        <th rowspan="2">CAUSE</th>
        <th colspan="2">CONSEQUENCES</th>
        <th rowspan="2">CAT</th>
        <th colspan="3">INHERENT RISK</th>
        <th rowspan="2">PRESENT / PLANNED PROTECTION (SAFEGUARDS)</th>
        <th colspan="3">MITIGATED RISK</th>
        <th rowspan="2">ADDITIONAL PROTECTION (RECOMMENDATIONS)</th>
        <th colspan="3">RESIDUAL RISK</th>
        <th rowspan="2">REMARKS</th>
        <th rowspan="2">STATUS</th>
        <th rowspan="2">LOPA</th>
        <th rowspan="2">BOWTIE</th>
      </tr>
      <tr>
        <th class="th-sub">Immediate</th>
        <th class="th-sub">Ultimate</th>
        <th class="th-sub">S</th><th class="th-sub">L</th><th class="th-sub">RR</th>
        <th class="th-sub">S</th><th class="th-sub">L</th><th class="th-sub">RR</th>
        <th class="th-sub">S</th><th class="th-sub">L</th><th class="th-sub">RR</th>
      </tr>
    </thead>
    <tbody>
      <tr><td colspan="20" class="node-banner">📁 NODE: Node 1: Unloading of Methanol </td></tr>
      <tr>
        <td align="center" rowspan="9">1</td>
        <td rowspan="9"><b>No or less flow of Methanol from tanker to storage tank V-2101A</b></td>
        <td rowspan="6">1.1 Pump failure P2101</td>
        <td rowspan="1">1.1.1 No transfer of Methanol to Storage tank V-2101A</td>
        <td rowspan="1">Production delay </td>
        <td rowspan="1" align="center">Asset</td>
        <td rowspan="1" align="center"><b>2</b></td>
        <td rowspan="1" align="center"><b>3</b></td>
        <td rowspan="1" align="center">6</td>
        <td rowspan="1">1.1.1.1 Alarm is available on Low flow of Methanol from FT 2101</td>
        <td rowspan="1" align="center"><b>2</b></td>
        <td rowspan="1" align="center"><b>2</b></td>
        <td rowspan="1" align="center">4</td>
        <td rowspan="1"></td>
        <td rowspan="1" align="center"><b></b></td>
        <td rowspan="1" align="center"><b></b></td>
        <td rowspan="1" align="center"></td>
        <td>Update P&amp;I d No. XXXXX for showing low alarm for FT 2101 </td>
        <td align="center"></td>
        <td rowspan="1" align="center"></td>
        <td rowspan="1" align="center"></td>
      </tr>
      <tr>
        <td rowspan="5">1.1.2 Reverse flow of Methanol from Storage tank V-2101 to tanker</td>
        <td rowspan="5">Potential overflow of Methanol from tanker leading to fire</td>
        <td rowspan="5" align="center">Safety</td>
        <td rowspan="5" align="center"><b>5</b></td>
        <td rowspan="5" align="center"><b>3</b></td>
        <td rowspan="5" align="center">15</td>
        <td rowspan="2">1.1.2.1 Human static dissipator is available</td>
        <td rowspan="5" align="center"><b>5</b></td>
        <td rowspan="5" align="center"><b>1</b></td>
        <td rowspan="5" align="center">5</td>
        <td rowspan="1">[R1] It is recommended to provide interlock</td>
        <td rowspan="5" align="center"><b>5</b></td>
        <td rowspan="5" align="center"><b>1</b></td>
        <td rowspan="5" align="center">5</td>
        <td></td>
        <td align="center"></td>
        <td rowspan="5" align="center">✓ LOPA</td>
        <td rowspan="5" align="center"></td>
      </tr>
      <tr>
        <td rowspan="4">[R2] Preventive inspection and maintenance</td>
        <td></td>
        <td align="center"></td>
      </tr>
      <tr>
        <td rowspan="1">1.1.2.2 Atex 2B classification equipment are used</td>
        <td></td>
        <td align="center"></td>
      </tr>
      <tr>
        <td rowspan="1">1.1.2.3 Two check valves are available</td>
        <td></td>
        <td align="center"></td>
      </tr>
      <tr>
        <td rowspan="1">1.1.2.4 Holes are available on the dip pipe</td>
        <td></td>
        <td align="center"></td>
      </tr>
      <tr>
        <td rowspan="1">1.2 Pipe Line from tanker to pump leak/hose leak/hose</td>
        <td rowspan="1">1.2.1 Methanol leakage from flanges or hose</td>
        <td rowspan="1">Possibility of fire</td>
        <td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td rowspan="1"></td><td></td><td></td><td rowspan="1"></td><td rowspan="1"></td>
      </tr>
    </tbody>
  </table>
</body>
</html>
`;

const toArrayBuffer = (str) => Uint8Array.from(Buffer.from(str, 'utf8')).buffer;

describe('parsePhaImportFile', () => {
  test('parses HTML-based .xls HAZOP export with 2-row headers, rowspan merges, node banner, and prefixes', () => {
    const buf = toArrayBuffer(SAMPLE_HTML_XLS);
    const result = parsePhaImportFile(buf, 'CMS.xls');

    expect(result.studyMeta).toEqual({
      studyName: 'CMS Plant HAZOP Study',
      projectName: 'CMS Plant HAZOP',
      facility: 'Shreas',
      plantUnit: 'CMS Plant'
    });

    expect(result.nodeGroups).toHaveLength(1);
    expect(result.nodeGroups[0].nodeName).toBe('Unloading of Methanol');

    const rows = result.nodeGroups[0].scenarios;
    expect(rows).toHaveLength(7);

    // Row 0: 1.1.1
    expect(rows[0].deviation).toBe('No or less flow of Methanol from tanker to storage tank V-2101A');
    expect(rows[0].cause).toBe('Pump failure P2101');
    expect(rows[0].consequencesImmediate).toBe('No transfer of Methanol to Storage tank V-2101A');
    expect(rows[0].consequencesUltimate).toBe('Production delay');
    expect(rows[0].consequenceCategory).toBe('Asset');
    expect(rows[0].inherentRiskS).toBe('2');
    expect(rows[0].inherentRiskL).toBe('3');
    expect(rows[0].inherentRiskRR).toBe('6');
    expect(rows[0].presentProtection).toBe('Alarm is available on Low flow of Methanol from FT 2101');
    expect(rows[0].mitigatedRiskS).toBe('2');
    expect(rows[0].mitigatedRiskL).toBe('2');
    expect(rows[0].mitigatedRiskRR).toBe('4');
    expect(rows[0].remarks).toBe('Update P&I d No. XXXXX for showing low alarm for FT 2101');

    // Rows 1..5 share 1.1.2 consequence group & LOPA flag
    expect(rows[1].consequencesImmediate).toBe('Reverse flow of Methanol from Storage tank V-2101 to tanker');
    expect(rows[1].additionalProtection).toBe('It is recommended to provide interlock');
    expect(rows[1].recommendationNo).toBe('R1');
    expect(rows[1].isLopa).toBe(true);

    // Row 2 shares safeguard 1.1.2.1 via rowspan=2 and gets [R2]
    expect(rows[2].consequenceGroupId).toBe(rows[1].consequenceGroupId);
    expect(rows[2].safeguardGroupId).toBeDefined();
    expect(rows[2].safeguardGroupId).toBe(rows[1].safeguardGroupId);
    expect(rows[2].presentProtection).toBe('Human static dissipator is available');
    expect(rows[2].additionalProtection).toBe('Preventive inspection and maintenance');
    expect(rows[2].recommendationNo).toBe('R2');

    // Row 3..5 carry consequence 1.1.2, inherent/mitigated/residual risk, and safeguard 1.1.2.2..4
    expect(rows[3].consequenceGroupId).toBe(rows[1].consequenceGroupId);
    expect(rows[3].presentProtection).toBe('Atex 2B classification equipment are used');
    expect(rows[4].presentProtection).toBe('Two check valves are available');
    expect(rows[5].presentProtection).toBe('Holes are available on the dip pipe');
    expect(rows[5].residualRiskS).toBe('5');
    expect(rows[5].residualRiskRR).toBe('5');

    // Row 6: cause 1.2
    expect(rows[6].cause).toBe('Pipe Line from tanker to pump leak/hose leak/hose');
    expect(rows[6].consequencesImmediate).toBe('Methanol leakage from flanges or hose');
  });

  test('parses flat CSV export and carries forward sub-rows and node names', () => {
    const csv = [
      'NODE,SR.,DEVIATION (PARAM),DEVIATION (MATERIAL),DEVIATION (EQUIPMENT),DEVIATION (INSTRUMENT),DEVIATION,CAUSE,CONSEQUENCE (IMMEDIATE),CONSEQUENCE (ULTIMATE),CAT,INHERENT RISK S,INHERENT RISK L,INHERENT RISK RR,EXISTING PROTECTION,MITIGATED RISK S,MITIGATED RISK L,MITIGATED RISK RR,ADDITIONAL PROTECTION,RESIDUAL RISK S,RESIDUAL RISK L,RESIDUAL RISK RR,REMARKS,STATUS,LOPA,BOWTIE',
      '"Feed Line",1,"Flow","Methanol","P-101","FT-101","No Flow","1.1 Pump trip","1.1.1 No feed","Tank empty","Asset",2,3,6,"1.1.1.1 Low flow alarm",2,2,4,"R1: Add interlock",2,1,2,"Check P&ID","Open","Yes","No"',
      '"Feed Line","","","","","","","","","","","","","","1.1.1.2 Check valve",2,2,4,"",2,1,2,"","","No","No"'
    ].join('\n');

    const buf = toArrayBuffer(csv);
    const result = parsePhaImportFile(buf, 'feed.csv');

    expect(result.nodeGroups).toHaveLength(1);
    expect(result.nodeGroups[0].nodeName).toBe('Feed Line');
    const rows = result.nodeGroups[0].scenarios;
    expect(rows).toHaveLength(2);
    expect(rows[0].isLopa).toBe(true);
    expect(rows[0].recommendationNo).toBe('R1');
    expect(rows[0].additionalProtection).toBe('Add interlock');
    expect(rows[1].deviation).toBe('No Flow');
    expect(rows[1].cause).toBe('Pump trip');
    expect(rows[1].consequencesImmediate).toBe('No feed');
    expect(rows[1].consequenceGroupId).toBe(rows[0].consequenceGroupId);
    expect(rows[1].presentProtection).toBe('Check valve');
  });
});
