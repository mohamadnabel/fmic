// ISO 3166-1 region codes, presented in English by Intl.DisplayNames.
const countryCodes = "AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW".split(" ");
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const commonNationalities: Record<string, string> = {
  SA: "Saudi", IN: "Indian", PK: "Pakistani", BD: "Bangladeshi", NP: "Nepali",
  PH: "Filipino", EG: "Egyptian", LK: "Sri Lankan", AE: "Emirati", QA: "Qatari",
  OM: "Omani", BH: "Bahraini", KW: "Kuwaiti", YE: "Yemeni", JO: "Jordanian",
  SY: "Syrian", SD: "Sudanese", ID: "Indonesian", GB: "British", US: "American",
};

export const nationalities = countryCodes.flatMap(code => [
  regionNames.of(code) ?? code, ...(commonNationalities[code] ? [commonNationalities[code]] : []),
]);

export const departments = [
  "Administration", "Commercial & Contracts", "Construction", "Design & Engineering",
  "Equipment & Fleet", "Estimating & Tendering", "Finance & Accounting", "Flooring",
  "Human Resources", "Health, Safety & Environment", "Logistics & Warehouse",
  "Maintenance", "MEP", "Procurement", "Project Management", "Quality Assurance & Control",
  "Site Operations",
];

export const jobTitles = [
  "Accountant", "Carpenter", "Civil Engineer", "Concrete Finisher", "Construction Manager",
  "Document Controller", "Electrician", "Equipment Operator", "Estimator", "Flooring Foreman",
  "Flooring Installer", "Flooring Technician", "Forklift Operator", "HSE Officer", "Laborer",
  "Land Surveyor", "Mason", "Mechanical Engineer", "Planning Engineer", "Plumber",
  "Procurement Officer", "Project Engineer", "Project Manager", "QA/QC Inspector",
  "Quantity Surveyor", "Safety Supervisor", "Site Engineer", "Site Foreman",
  "Site Supervisor", "Steel Fixer", "Storekeeper", "Tile Setter", "Welder",
];

export function employeeOptions(defaults: string[], existing: string[]) {
  return [...new Set([...defaults, ...existing.map(value => value?.trim()).filter(Boolean)])]
    .sort((a, b) => a.localeCompare(b, "en"));
}


const arabicRegions = new Intl.DisplayNames(["ar"], { type: "region" });
export const nationalityDisplay = new Map(countryCodes.map(code => [
  regionNames.of(code) ?? code, arabicRegions.of(code) ?? code,
]));
