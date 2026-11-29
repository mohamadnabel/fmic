import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';

const operation = process.argv[2];
if (!process.env.DATABASE_URL || !['migrate', 'migrate-reviews', 'migrate-employee-codes', 'migrate-attendance', 'prune-attendance', 'bootstrap', 'recover-admin', 'prune'].includes(operation)) {
  throw new Error('Set DATABASE_URL and choose migrate, migrate-reviews, migrate-employee-codes, migrate-attendance, prune-attendance, bootstrap, recover-admin, or prune.');
}
const connection = await mysql.createConnection(process.env.DATABASE_URL);
try {
  if (operation === 'prune-attendance') {
    const configured = Number(process.env.ATTENDANCE_GPS_RETENTION_DAYS ?? 30);
    if (!Number.isInteger(configured) || configured < 1 || configured > 365) throw new Error('Invalid attendance GPS retention.');
    const [result] = await connection.execute(`
      UPDATE AttendanceEvent SET latitude = NULL, longitude = NULL, accuracy = NULL, distance = NULL, readingAt = NULL
      WHERE recordedAt < TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)) AND (latitude IS NOT NULL OR readingAt IS NOT NULL)`,
    [-configured]);
    console.log(`Precise attendance location data cleared from ${result.affectedRows} expired event(s).`);
  } else if (operation === 'migrate-employee-codes') {
    const sql = await readFile(new URL('../migrations/003-employee-codes.sql', import.meta.url), 'utf8');
    for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) {
      await connection.query(statement);
    }
    console.log('Employee code migration applied.');
  } else if (operation === 'migrate' || operation === 'migrate-reviews' || operation === 'migrate-attendance') {
    const [[column]] = await connection.query(`
      SELECT COLUMN_TYPE AS type, CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Employee' AND COLUMN_NAME = 'id'`);
    if (!column || !/^varchar\(\d+\)$/.test(column.type) ||
        !/^\w+$/.test(column.charset ?? '') || !/^\w+$/.test(column.collation ?? '')) {
      throw new Error('Expected the existing Employee.id to be a VARCHAR primary key.');
    }
    const key = `${column.type} CHARACTER SET ${column.charset} COLLATE ${column.collation}`;
    const file = {
      migrate: '001-access.sql', 'migrate-reviews': '002-performance-reviews.sql', 'migrate-attendance': '004-attendance.sql',
    }[operation];
    const sql = await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8');
    for (const statement of sql.replaceAll('__EMPLOYEE_KEY__', key).split(';').map(s => s.trim()).filter(Boolean)) {
      await connection.query(statement);
    }
    if (operation === 'migrate-attendance') {
      console.log('Attendance migration applied.');
    } else if (operation === 'migrate-reviews') {
      console.log('Performance review migration applied.');
    } else {
      // Expand existing columns in place without rewriting or removing stored values.
      const columns = [
        ['CustodyTransaction', 'status', "enum('PENDING','APPROVED','REJECTED')", "ENUM('PENDING','APPROVED','REJECTED','SETTLED') NOT NULL DEFAULT 'PENDING'"],
        ['OvertimeLog', 'status', "enum('PENDING','APPROVED','REJECTED')", "ENUM('PENDING','APPROVED','REJECTED','PAID') NOT NULL DEFAULT 'PENDING'"],
        ['CustodyTransaction', 'receiptUrl', 'varchar(191)', 'TEXT NULL'],
      ];
      for (const [table, name, expected, definition] of columns) {
        const [[current]] = await connection.execute(
          'SELECT COLUMN_TYPE AS type, CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation ' +
          'FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, name]);
        const next = definition.split(' NOT NULL')[0].split(' NULL')[0];
        if (current?.type === next.replace(/^(ENUM|TEXT)/, value => value.toLowerCase())) continue;
        if (current?.type !== expected || !/^\w+$/.test(current.charset ?? '') || !/^\w+$/.test(current.collation ?? '')) {
          throw new Error(`Unexpected definition for ${table}.${name}. Review before applying the expansion.`);
        }
        const sql = definition.replace(next, `${next} CHARACTER SET ${current.charset} COLLATE ${current.collation}`);
        await connection.query(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${name}\` ${sql}`);
      }
      console.log('Access migration applied.');
    }
  } else if (operation === 'bootstrap' || operation === 'recover-admin') {
    const code = process.argv[3]?.trim();
    if (!code || process.stdin.isTTY) throw new Error('Pass an existing employee code and pipe the temporary password through stdin.');
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
    if ([...password].length < 14 || Buffer.byteLength(password) > 72) {
      throw new Error('Password must have at least 14 characters and at most 72 UTF-8 bytes.');
    }
    const hash = await bcrypt.hash(password, 12);
    await connection.beginTransaction();
    try {
      await connection.query('SELECT id FROM AuthSetup WHERE id = 1 FOR UPDATE');
      const [[employee]] = await connection.execute(
        'SELECT id FROM Employee WHERE employeeCode = ? AND isActive = TRUE FOR UPDATE', [code],
      );
      if (!employee) throw new Error('No active employee matches that code.');
      if (operation === 'bootstrap') {
        const [accounts] = await connection.query('SELECT employeeId FROM AuthAccount LIMIT 1');
        if (accounts.length) throw new Error('Bootstrap is only available before the first account exists.');
        await connection.execute(
          "INSERT INTO AuthAccount (employeeId, role, passwordHash) VALUES (?, 'ADMIN', ?)", [employee.id, hash],
        );
      } else {
        const [result] = await connection.execute(`
          UPDATE AuthAccount SET passwordHash = ?, mustChangePassword = TRUE, version = version + 1
          WHERE employeeId = ? AND enabled = TRUE AND role IN ('ADMIN', 'CEO')`, [hash, employee.id]);
        if (result.affectedRows !== 1) throw new Error('This employee has no enabled ADMIN or CEO account.');
        await connection.execute('DELETE FROM AuthSession WHERE employeeId = ?', [employee.id]);
      }
      await connection.execute('DELETE FROM AuthThrottle WHERE digest = UNHEX(SHA2(?, 256))', [`account:${employee.id}`]);
      await connection.commit();
      console.log(operation === 'bootstrap' ? 'Administrator created.' : 'Administrator password reset.');
      console.log('The temporary password must be changed on first sign-in.');
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  } else {
    await connection.query('DELETE FROM AuthSession WHERE expiresAt <= UTC_TIMESTAMP()');
    await connection.query('DELETE FROM AuthThrottle WHERE expiresAt <= UTC_TIMESTAMP()');
    console.log('Expired sessions and rate limits removed.');
  }
} catch (error) {
  console.error(error.code ? `Database operation failed (${error.code}).` : error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}
