#!/usr/bin/env bash
# Runs the security checks against a throw-away local PostgreSQL database (never production).
# Usage: PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash tests/security/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=qm_security_test
P="psql -q -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB"
sed 's/TEACHER_EMAIL/sir@example.com/g' migrations/004_security.sql > /tmp/qm_004.sql
$P -d $DB -f tests/security/00_supabase_stub.sql -f supabase.sql -f /tmp/qm_004.sql \
  -f migrations/005_students.sql -f tests/security/10_seed.sql
$P -d $DB -f migrations/006_security_hardening.sql
$P -d $DB -f migrations/006_security_hardening.sql # must be safe to run twice
$P -d $DB -f migrations/007_security_followup.sql
$P -d $DB -f migrations/007_security_followup.sql
psql -d $DB -f tests/security/20_checks.sql
psql -d $DB -f tests/security/30_followup_checks.sql
