CREATE TABLE IF NOT EXISTS EmployeeCodeSequence (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  lastNumber BIGINT UNSIGNED NOT NULL,
  CONSTRAINT employee_code_sequence_singleton CHECK (id = 1)
) ENGINE=InnoDB;

INSERT INTO EmployeeCodeSequence (id, lastNumber)
SELECT 1, existing.highest
FROM (
  SELECT COALESCE(MAX(CAST(SUBSTRING(employeeCode, 5) AS UNSIGNED)), 0) AS highest
  FROM Employee
  WHERE REGEXP_LIKE(employeeCode, '^FMIC0*[0-9]{1,18}$', 'i')
) AS existing
ON DUPLICATE KEY UPDATE lastNumber = GREATEST(lastNumber, existing.highest);
