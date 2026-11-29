CREATE TABLE IF NOT EXISTS AttendanceLocation (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  name VARCHAR(191) NOT NULL,
  type ENUM('WAREHOUSE','PROJECT_SITE','OFFICE','OTHER') NOT NULL,
  project VARCHAR(191) NOT NULL,
  address VARCHAR(500) NOT NULL,
  latitude DOUBLE NOT NULL,
  longitude DOUBLE NOT NULL,
  radius SMALLINT UNSIGNED NOT NULL,
  supervisorId __EMPLOYEE_KEY__ NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes VARCHAR(1000) NOT NULL,
  CHECK (latitude BETWEEN -90 AND 90),
  CHECK (longitude BETWEEN -180 AND 180),
  CHECK (radius BETWEEN 10 AND 5000),
  FOREIGN KEY (supervisorId) REFERENCES Employee(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS AttendanceSchedule (
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  days TINYINT UNSIGNED NOT NULL,
  startMinute SMALLINT UNSIGNED NOT NULL,
  endMinute SMALLINT UNSIGNED NOT NULL,
  breakMinutes SMALLINT UNSIGNED NOT NULL,
  graceMinutes SMALLINT UNSIGNED NOT NULL,
  CHECK (days BETWEEN 1 AND 127),
  CHECK (startMinute < 1440 AND endMinute < 1440 AND startMinute <> endMinute),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceAssignment (
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  employeeId __EMPLOYEE_KEY__ NOT NULL,
  assignedAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (locationId, employeeId),
  KEY (employeeId, assignedAt),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id),
  FOREIGN KEY (employeeId) REFERENCES Employee(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceSession (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  employeeId __EMPLOYEE_KEY__ NOT NULL,
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  workDay DATE NOT NULL,
  checkIn DATETIME(3) NOT NULL,
  checkOut DATETIME(3) NULL,
  scheduledStart DATETIME NOT NULL,
  scheduledEnd DATETIME NOT NULL,
  breakMinutes SMALLINT UNSIGNED NOT NULL,
  graceMinutes SMALLINT UNSIGNED NOT NULL,
  corrected BOOLEAN NOT NULL DEFAULT FALSE,
  activeEmployeeId __EMPLOYEE_KEY__ GENERATED ALWAYS AS (IF(checkOut IS NULL, employeeId, NULL)) STORED,
  UNIQUE KEY (activeEmployeeId),
  KEY (workDay, employeeId),
  KEY (employeeId, checkIn),
  CHECK (checkOut IS NULL OR checkOut > checkIn),
  FOREIGN KEY (employeeId) REFERENCES Employee(id),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceEvent (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  employeeId __EMPLOYEE_KEY__ NOT NULL,
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sessionId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  kind ENUM('IN','OUT','FAILED','CORRECTED') NOT NULL,
  reason VARCHAR(80) NULL,
  recordedAt DATETIME(3) NOT NULL,
  latitude DOUBLE NULL,
  longitude DOUBLE NULL,
  accuracy DOUBLE NULL,
  distance DOUBLE NULL,
  readingAt DATETIME(3) NULL,
  flagged BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY (employeeId, readingAt),
  KEY (recordedAt, employeeId),
  KEY (employeeId, recordedAt),
  KEY (sessionId),
  FOREIGN KEY (employeeId) REFERENCES Employee(id),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id),
  FOREIGN KEY (sessionId) REFERENCES AttendanceSession(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceCorrection (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  employeeId __EMPLOYEE_KEY__ NOT NULL,
  requesterId __EMPLOYEE_KEY__ NOT NULL,
  reviewerId __EMPLOYEE_KEY__ NULL,
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sessionId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  workDay DATE NOT NULL,
  requestedIn DATETIME(3) NULL,
  requestedOut DATETIME(3) NULL,
  reason VARCHAR(1500) NOT NULL,
  attachment MEDIUMBLOB NULL,
  attachmentType VARCHAR(32) NULL,
  status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  submittedAt DATETIME(3) NOT NULL,
  reviewedAt DATETIME(3) NULL,
  reviewNotes VARCHAR(1500) NULL,
  KEY (workDay, employeeId, status),
  FOREIGN KEY (employeeId) REFERENCES Employee(id),
  FOREIGN KEY (requesterId) REFERENCES Employee(id),
  FOREIGN KEY (reviewerId) REFERENCES Employee(id),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id),
  FOREIGN KEY (sessionId) REFERENCES AttendanceSession(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS AttendanceAudit (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  actorId __EMPLOYEE_KEY__ NOT NULL,
  employeeId __EMPLOYEE_KEY__ NULL,
  action VARCHAR(50) NOT NULL,
  entityId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  details JSON NOT NULL,
  createdAt DATETIME(3) NOT NULL,
  KEY (createdAt),
  KEY (employeeId, createdAt),
  FOREIGN KEY (actorId) REFERENCES Employee(id),
  FOREIGN KEY (employeeId) REFERENCES Employee(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceAssignmentArchive (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  employeeId __EMPLOYEE_KEY__ NOT NULL,
  assignedAt DATETIME(3) NOT NULL,
  unassignedAt DATETIME(3) NOT NULL,
  KEY (employeeId, assignedAt, unassignedAt),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id),
  FOREIGN KEY (employeeId) REFERENCES Employee(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceScheduleRevision (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  locationId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  effectiveAt DATETIME(3) NOT NULL,
  active BOOLEAN NOT NULL,
  days TINYINT UNSIGNED NOT NULL,
  startMinute SMALLINT UNSIGNED NOT NULL,
  endMinute SMALLINT UNSIGNED NOT NULL,
  breakMinutes SMALLINT UNSIGNED NOT NULL,
  graceMinutes SMALLINT UNSIGNED NOT NULL,
  KEY (locationId, effectiveAt, id),
  FOREIGN KEY (locationId) REFERENCES AttendanceLocation(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AttendanceMaintenance (
  id TINYINT UNSIGNED PRIMARY KEY,
  lastGpsPrune DATETIME(3) NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO AttendanceMaintenance (id) VALUES (1);
