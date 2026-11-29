CREATE TABLE IF NOT EXISTS PerformanceReview (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  employeeId __EMPLOYEE_KEY__ NOT NULL,
  supervisorId __EMPLOYEE_KEY__ NOT NULL,
  cadence ENUM('THREE_DAY','WEEKLY') NOT NULL,
  periodEnd DATE NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  site VARCHAR(191) NOT NULL,
  feedback TEXT NOT NULL,
  createdAt DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY review_interval (employeeId, supervisorId, cadence, periodEnd),
  KEY review_recent (periodEnd, createdAt, id),
  KEY review_supervisor (supervisorId, employeeId, periodEnd),
  CONSTRAINT review_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT review_distinct_employee CHECK (employeeId <> supervisorId),
  FOREIGN KEY (employeeId) REFERENCES Employee(id),
  FOREIGN KEY (supervisorId) REFERENCES Employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
