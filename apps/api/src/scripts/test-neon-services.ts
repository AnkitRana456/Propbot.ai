import 'dotenv/config';
import { neonService } from '../modules/neon/neon.service.js';

async function main() {
  console.log('\n===============================================================');
  console.log('       PROPBOT PRO — NEON PLATFORM END-TO-END VERIFICATION     ');
  console.log('===============================================================\n');

  console.log('Testing provisioned Neon services...\n');

  const status = await neonService.verifyAll();

  // 1. Postgres
  console.log('1. Neon Postgres:');
  console.log(`   Status:   ${status.postgres.status.toUpperCase()}`);
  if (status.postgres.database) console.log(`   Database: ${status.postgres.database}`);
  if (status.postgres.error) console.log(`   Error:    ${status.postgres.error}`);

  // 2. Object Storage
  console.log('\n2. Neon Object Storage (S3):');
  console.log(`   Status:   ${status.objectStorage.status.toUpperCase()}`);
  console.log(`   Bucket:   ${status.objectStorage.bucket}`);
  console.log(`   Objects:  ${status.objectStorage.keyCount ?? 0}`);
  if (status.objectStorage.error) console.log(`   Error:    ${status.objectStorage.error}`);

  // Also test write and read-back for Object Storage
  try {
    const testKey = `neon-test-${Date.now()}.txt`;
    const testPayload = `PropBot Neon Object Storage Verification - ${new Date().toISOString()}`;
    const readBack = await neonService.uploadAndReadBack(testKey, testPayload);
    const matched = readBack === testPayload;
    console.log(`   Roundtrip Write/Read: ${matched ? 'PASS (Content matches)' : 'FAIL'}`);
  } catch (err: unknown) {
    console.log(`   Roundtrip Error: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 3. AI Gateway
  console.log('\n3. Neon AI Gateway:');
  console.log(`   Status:   ${status.aiGateway.status.toUpperCase()}`);
  if (status.aiGateway.baseUrl) console.log(`   Base URL: ${status.aiGateway.baseUrl}`);
  if (status.aiGateway.modelsCount !== undefined) console.log(`   Models:   ${status.aiGateway.modelsCount} available in catalog`);
  if (status.aiGateway.error) console.log(`   Error:    ${status.aiGateway.error}`);

  // 4. Serverless Functions
  console.log('\n4. Neon Serverless Functions:');
  console.log(`   Status:   ${status.functions.status.toUpperCase()}`);
  if (status.functions.functionUrl) console.log(`   URL:      ${status.functions.functionUrl}`);
  if (status.functions.result) console.log(`   Result:   "${status.functions.result}"`);
  if (status.functions.error) console.log(`   Error:    ${status.functions.error}`);

  // 5. Realtime
  console.log('\n5. Neon Realtime:');
  console.log(`   Status:   ${status.realtime.status.toUpperCase()}`);
  if (status.realtime.realtimeUrl) console.log(`   URL:      ${status.realtime.realtimeUrl}`);
  if (status.realtime.error) console.log(`   Error:    ${status.realtime.error}`);

  console.log('\n===============================================================');
  const allHealthy = Object.values(status).every(s => s.status === 'healthy');
  if (allHealthy) {
    console.log(' [SUCCESS] All 5 Neon services are operational and wired!');
  } else {
    console.log(' [NOTE] Some services reported non-critical warnings.');
  }
  console.log('===============================================================\n');

  process.exit(allHealthy ? 0 : 1);
}

main().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
