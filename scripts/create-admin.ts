import dns from "node:dns";
import { ADMIN_ROLES, type AdminRole } from "../src/lib/admin-permissions";
import { createOrUpdateAdminAccount } from "../src/lib/admin-store";

// Avoid Windows/ISP DNS SRV failures (querySrv EBADRESP / ECONNREFUSED) when connecting to MongoDB Atlas from CLI
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {
  // fall back to system DNS if restricted
}

async function main() {
  const [emailArg, passwordArg, fullNameArg, roleArg] = process.argv.slice(2);
  if (!emailArg || !passwordArg) {
    console.error(
      "Usage: npm run admin:create -- <email> <password(8+ chars)> [fullName] [super_admin|academic_admin|examination_admin|moderator|analyst]"
    );
    process.exit(1);
  }

  if (passwordArg.length < 8) {
    console.error("Error: Password must be at least 8 characters.");
    process.exit(1);
  }

  const adminRole: AdminRole =
    roleArg && ADMIN_ROLES.includes(roleArg as AdminRole)
      ? (roleArg as AdminRole)
      : "super_admin";

  const { admin, updated } = await createOrUpdateAdminAccount({
    email: emailArg,
    password: passwordArg,
    fullName: fullNameArg || "Scrimm Admin",
    adminRole,
  });

  console.log(
    updated
      ? `Updated Admin account ${admin.email} (role=${admin.adminRole}, id=${admin.id}).`
      : `Created Admin account ${admin.email} (role=${admin.adminRole}, id=${admin.id}).`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
