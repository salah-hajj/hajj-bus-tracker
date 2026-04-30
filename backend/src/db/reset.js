/**
 * db/reset.js
 * يحذف بيانات الرحلات فقط — الإعدادات والمستخدمون يبقون
 * يُستخدم للـ Pilot أو بين موسمين
 */
require('dotenv').config();
const { Pool } = require('pg');
const readline = require('readline');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function reset(confirmed = false) {
  if (!confirmed) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise(resolve => {
      rl.question(
        '⚠️  سيتم حذف جميع الرحلات والأحداث والتنبيهات.\n' +
        '    المستخدمون والإعدادات والمواقع ستبقى.\n' +
        '    اكتب "نعم" للتأكيد: ',
        async (ans) => {
          rl.close();
          if (ans.trim() !== 'نعم') {
            console.log('❌ تم الإلغاء');
            process.exit(0);
          }
          resolve();
        }
      );
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE alerts    RESTART IDENTITY CASCADE');
    await client.query('TRUNCATE events    RESTART IDENTITY CASCADE');
    await client.query('TRUNCATE trips     RESTART IDENTITY CASCADE');
    await client.query('COMMIT');
    console.log('✅ تم إعادة ضبط النظام — الرحلات والأحداث والتنبيهات حُذفت');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ خطأ:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

// يمكن استدعاؤه برمجياً مع confirmed=true من API المشرف
module.exports = { reset };

if (require.main === module) reset();
