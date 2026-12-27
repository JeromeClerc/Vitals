-- ============================================================================
-- Vitals SQL — Schéma MariaDB (Hébergement Suisse / Infomaniak)
-- Encodage : utf8mb4_unicode_ci | Moteur : InnoDB
-- Version : 2.3.3
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Organisations / Entreprises (ex: Cabinet d'infirmières)
CREATE TABLE IF NOT EXISTS organizations (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(190) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Utilisateurs (Entreprise / Indépendant / Proche aidant)
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(190) NOT NULL DEFAULT '',
  account_type ENUM('organization', 'independent', 'private') NOT NULL DEFAULT 'private',
  organization_id VARCHAR(64) NULL,
  org_role ENUM('admin', 'manager', 'caregiver') NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_org (organization_id),
  CONSTRAINT fk_users_org
    FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Invitations par e-mail pour les comptes Entreprise
CREATE TABLE IF NOT EXISTS organization_invitations (
  id VARCHAR(64) NOT NULL,
  organization_id VARCHAR(64) NOT NULL,
  email VARCHAR(190) NOT NULL,
  role ENUM('admin', 'manager', 'caregiver') NOT NULL DEFAULT 'caregiver',
  token VARCHAR(128) NOT NULL,
  status ENUM('pending', 'accepted', 'revoked') NOT NULL DEFAULT 'pending',
  invited_by_user_id VARCHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_org_inv_token (token),
  KEY idx_org_inv_org (organization_id),
  KEY idx_org_inv_email (email),
  CONSTRAINT fk_org_inv_org
    FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_org_inv_by
    FOREIGN KEY (invited_by_user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Patients (rattachés à un propriétaire et/ou une organisation + soignant attribué)
CREATE TABLE IF NOT EXISTS patients (
  id VARCHAR(64) NOT NULL,
  owner_user_id VARCHAR(64) NOT NULL,
  organization_id VARCHAR(64) NULL,
  assigned_user_id VARCHAR(64) NULL,
  first_name VARCHAR(120) NOT NULL,
  last_name VARCHAR(120) NOT NULL,
  birth_date DATE NULL,
  profile_json LONGTEXT NOT NULL,
  tracked_vitals_json TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_patients_owner (owner_user_id),
  KEY idx_patients_org (organization_id),
  KEY idx_patients_assigned (assigned_user_id),
  KEY idx_patients_alpha (last_name, first_name),
  CONSTRAINT fk_patients_owner
    FOREIGN KEY (owner_user_id) REFERENCES users(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_patients_org
    FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_patients_assigned
    FOREIGN KEY (assigned_user_id) REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Mesures de pression artérielle
CREATE TABLE IF NOT EXISTS blood_pressure_entries (
  id VARCHAR(64) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  measured_at DATETIME NOT NULL,
  measured_at_iso VARCHAR(40) NOT NULL,
  systolic SMALLINT UNSIGNED NOT NULL,
  diastolic SMALLINT UNSIGNED NOT NULL,
  heart_rate SMALLINT UNSIGNED NULL,
  context VARCHAR(40) NULL,
  symptoms_json TEXT NOT NULL,
  note TEXT NULL,
  field_statuses_json TEXT NOT NULL,
  global_status ENUM('green', 'orange', 'red') NOT NULL,
  ai_analysis_json LONGTEXT NULL,
  created_by_user_id VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_bp_patient_date (patient_id, measured_at DESC),
  CONSTRAINT fk_bp_patient
    FOREIGN KEY (patient_id) REFERENCES patients(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Autres constantes vitales (poids, glycémie, SpO2, température)
CREATE TABLE IF NOT EXISTS vital_entries (
  id VARCHAR(64) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  type ENUM('weight', 'glucose', 'spo2', 'temperature') NOT NULL,
  measured_at DATETIME NOT NULL,
  measured_at_iso VARCHAR(40) NOT NULL,
  value DECIMAL(8,2) NOT NULL,
  unit VARCHAR(16) NOT NULL,
  context VARCHAR(64) NULL,
  symptoms_json TEXT NOT NULL,
  note TEXT NULL,
  status ENUM('green', 'orange', 'red') NOT NULL,
  ai_note TEXT NULL,
  created_by_user_id VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_vital_patient_date (patient_id, measured_at DESC),
  KEY idx_vital_patient_type (patient_id, type),
  CONSTRAINT fk_vital_patient
    FOREIGN KEY (patient_id) REFERENCES patients(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Série temporelle unifiée de fréquence cardiaque (BPM)
CREATE TABLE IF NOT EXISTS heart_rate_entries (
  id VARCHAR(64) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  measured_at DATETIME NOT NULL,
  measured_at_iso VARCHAR(40) NOT NULL,
  value SMALLINT UNSIGNED NOT NULL,
  source ENUM('blood_pressure', 'spo2', 'manual') NOT NULL,
  linked_record_id VARCHAR(64) NULL,
  context VARCHAR(64) NULL,
  symptoms_json TEXT NOT NULL,
  note TEXT NULL,
  status ENUM('green', 'orange', 'red') NOT NULL,
  created_by_user_id VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_hr_patient_date (patient_id, measured_at DESC),
  KEY idx_hr_linked (linked_record_id),
  CONSTRAINT fk_hr_patient
    FOREIGN KEY (patient_id) REFERENCES patients(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Ordonnances médicales (actives et archivées)
CREATE TABLE IF NOT EXISTS prescriptions (
  id VARCHAR(64) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  medecin VARCHAR(190) NOT NULL,
  date_emission DATE NOT NULL,
  portee VARCHAR(120) NOT NULL DEFAULT '1 traitement',
  status ENUM('active', 'archived') NOT NULL DEFAULT 'active',
  source_file_name VARCHAR(255) NULL,
  medicaments_json LONGTEXT NOT NULL,
  created_at_iso VARCHAR(40) NOT NULL,
  updated_at_iso VARCHAR(40) NOT NULL,
  archived_at_iso VARCHAR(40) NULL,
  PRIMARY KEY (id),
  KEY idx_presc_patient_status (patient_id, status),
  KEY idx_presc_date (date_emission DESC),
  CONSTRAINT fk_presc_patient
    FOREIGN KEY (patient_id) REFERENCES patients(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Prises horodatées du semainier
CREATE TABLE IF NOT EXISTS medication_intakes (
  id VARCHAR(96) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  prescription_id VARCHAR(64) NOT NULL,
  medication_id VARCHAR(64) NOT NULL,
  medication_name VARCHAR(190) NOT NULL,
  dosage VARCHAR(120) NOT NULL DEFAULT '',
  intake_date DATE NOT NULL,
  moment ENUM('matin', 'midi', 'soir', 'coucher') NOT NULL,
  quantite DECIMAL(6,2) NOT NULL DEFAULT 1.00,
  en_reserve TINYINT(1) NOT NULL DEFAULT 0,
  taken_at_iso VARCHAR(40) NOT NULL,
  note TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_intake_patient_date (patient_id, intake_date DESC),
  KEY idx_intake_presc (prescription_id),
  CONSTRAINT fk_intake_patient
    FOREIGN KEY (patient_id) REFERENCES patients(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_intake_presc
    FOREIGN KEY (prescription_id) REFERENCES prescriptions(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Paramètres de notifications e-mail de rupture de stock (par patient)
CREATE TABLE IF NOT EXISTS stock_notification_settings (
  patient_id VARCHAR(64) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  email VARCHAR(190) NOT NULL DEFAULT '',
  alert_days_before_runout SMALLINT UNSIGNED NOT NULL DEFAULT 6,
  reserve_low_threshold SMALLINT UNSIGNED NOT NULL DEFAULT 4,
  last_alert_sent_date DATE NULL,
  updated_at_iso VARCHAR(40) NULL,
  PRIMARY KEY (patient_id),
  CONSTRAINT fk_stock_notif_patient
    FOREIGN KEY (patient_id) REFERENCES patients(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
