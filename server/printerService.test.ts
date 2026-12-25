import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCupsPrintersOutput, parseWindowsPrintersJson } from './printerService';

test('parseWindowsPrintersJson extracts all installed printers with accurate default and status', () => {
  const sampleJson = JSON.stringify([
    { Name: 'EPSON TM-T20III Receipt', Default: false, WorkOffline: false, PrinterStatus: 3, PortName: 'USB001' },
    { Name: 'HP LaserJet Pro M404dn', Default: true, WorkOffline: false, PrinterStatus: 3, PortName: 'WSD-123' },
    { Name: 'Brother QL-800', Default: false, WorkOffline: true, PrinterStatus: 3, PortName: 'USB002' },
    { Name: 'Microsoft Print to PDF', Default: false, WorkOffline: false, PrinterStatus: 'Normal', PortName: 'PORTPROMPT:' },
  ]);

  const result = parseWindowsPrintersJson(sampleJson);
  assert.equal(result.defaultPrinter, 'HP LaserJet Pro M404dn');
  assert.equal(result.printers.length, 4);
  // Default printer is listed first, followed by alphabetical order
  assert.deepEqual(
    result.printers.map((p) => p.name),
    [
      'HP LaserJet Pro M404dn',
      'Brother QL-800',
      'EPSON TM-T20III Receipt',
      'Microsoft Print to PDF',
    ]
  );
  assert.equal(result.printers[0].isDefault, true);
  assert.equal(result.printers[1].status, 'Offline');
  assert.equal(result.printers[2].status, 'Pronta');
});

test('parseCupsPrintersOutput merges lpstat -p, -a, -e, and -d without duplicates', () => {
  const lpstatP = [
    'printer EPSON_TM_T20III is idle. enabled since Fri Jan 01 10:00:00 2026',
    'printer HP_LaserJet_Banco disabled since Fri Jan 01 10:00:00 2026 - paused',
  ].join('\n');
  const lpstatA = [
    'EPSON_TM_T20III accepting requests since Fri Jan 01 10:00:00 2026',
    'Brother_HL_L2350DW accepting requests since Fri Jan 01 10:00:00 2026',
  ].join('\n');
  const lpstatE = ['EPSON_TM_T20III', 'Canon_AirPrint_Ufficio'].join('\n');
  const lpstatD = 'system default destination: Brother_HL_L2350DW';

  const result = parseCupsPrintersOutput(lpstatP, lpstatA, lpstatE, lpstatD);
  assert.equal(result.defaultPrinter, 'Brother_HL_L2350DW');
  assert.equal(result.printers.length, 4);
  assert.deepEqual(
    result.printers.map((p) => p.name),
    [
      'Brother_HL_L2350DW',
      'Canon_AirPrint_Ufficio',
      'EPSON_TM_T20III',
      'HP_LaserJet_Banco',
    ]
  );
  assert.equal(result.printers[0].isDefault, true);
  assert.equal(result.printers[3].status, 'Disabilitata');
});
