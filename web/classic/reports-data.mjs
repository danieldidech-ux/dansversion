// Every report on ILGA's Legislative Reports page, under ILGA's own headings and link names.
// year, date and range reports are built by ILGA on request; the inquiry lists are too.
// Reports with a file are issued by ILGA as PDF or CSV files several times a day and are
// saved as readable data by scripts/refresh-reports.mjs, which also reports any change here.
export const reportGroups=[
 {title:'Categorized Reports',by:'year',sections:[
  ['Appropriation Bills',[
   {id:'cr-1',label:'House',title:'House Appropriation Bills'},
   {id:'cr-2',label:'Senate',title:'Senate Appropriation Bills'},
   {id:'cr-3',label:'Bills Passed Both Houses',title:'Appropriation Bills Passed Both Houses'},
  ]],
  ['Bill',[
   {id:'cr-6',label:'House Bills Passed Both Houses',title:'House Bills Passed Both Houses'},
   {id:'cr-7',label:'Senate Bills Passed Both Houses',title:'Senate Bills Passed Both Houses'},
   {id:'cr-21',label:'House and Senate Bills Passed Both Houses',title:'House and Senate Bills Passed Both Houses'},
  ]],
  ['Public Acts',[
   {id:'cr-9',label:'House Bills With Public Acts',title:'House Bills With Public Acts'},
   {id:'cr-10',label:'Senate Bills With Public Acts',title:'Senate Bills With Public Acts'},
   {id:'cr-5',label:'Appropriation Bills With Public Acts',title:'Appropriation Bills With Public Acts'},
  ]],
  ['Governor Action',[
   {id:'cr-8',label:'Pending Governor Action',title:'Bills Pending Governor Action'},
   {id:'cr-11',label:'Total Veto',title:'Governor Action - Total Veto'},
   {id:'cr-12',label:'Item Veto',title:'Governor Action - Item Veto'},
   {id:'cr-13',label:'Reduction Veto',title:'Governor Action - Reduction Veto'},
   {id:'cr-14',label:'Item/Reduction Veto',title:'Governor Action - Item/Reduction Veto'},
   {id:'cr-15',label:'Amendatory Veto',title:'Governor Action - Amendatory Veto'},
  ]],
  ['Final Action',[
   {id:'cr-16',label:'Vetoes Overridden',title:'Final Action - Vetoes Overridden'},
   {id:'cr-17',label:'Item Vetoes Overridden',title:'Final Action - Item Vetoes Overridden'},
   {id:'cr-18',label:'Reductions Restored',title:'Final Action - Reductions Restored'},
   {id:'cr-19',label:'Amendatory Veto Accepted',title:'Final Action - Amendatory Veto Accepted'},
   {id:'cr-20',label:'Amendatory Veto Overridden',title:'Final Action - Amendatory Veto Overridden'},
  ]],
 ]},
 {title:'Inquiry Reports',sections:[
  ['Bills',[
   {id:'house-consent-calendar',label:'On House Consent Calendar',title:'Bills on the House Consent Calendar',inquiry:'CalendarConsentBillListRpt',chamber:'H'},
   {id:'bills-by-senate-sponsor',label:'By Senate Sponsor',title:'Bills by Senate Sponsor',inquiry:'SponsorBillListRpt',chamber:'S'},
   {id:'bills-by-house-sponsor',label:'By House Sponsor',title:'Bills by House Sponsor',inquiry:'SponsorBillListRpt',chamber:'H'},
  ]],
  ['Votes',[
   {id:'member-votes',label:'Member Vote Detail',title:'Member Vote Detail',file:'{ga}MemberVotes.csv'},
  ]],
  ['Legislation',[
   {id:'house-rules-committee',label:'In House Rules Committee',title:'Legislation in the House Rules Committee',inquiry:'RulesCommitteeRpt',chamber:'H'},
   {id:'senate-assignments-committee',label:'In Senate Assignments Committee',title:'Legislation in the Senate Assignments Committee',inquiry:'RulesCommitteeRpt',chamber:'S'},
   {id:'house-standing-committees',label:'In House Standing Committee',title:'Legislation in House Standing Committees',inquiry:'CommitteeBillListRpt',chamber:'H'},
   {id:'senate-standing-committees',label:'In Senate Standing Committee',title:'Legislation in Senate Standing Committees',inquiry:'CommitteeBillListRpt',chamber:'S'},
   {id:'house-subcommittees',label:'In House Sub-Committees',title:'Legislation in House Subcommittees',inquiry:'SubCommitteeBillListReport',chamber:'H'},
   {id:'senate-subcommittees',label:'In Senate Sub-Committees',title:'Legislation in Senate Subcommittees',inquiry:'SubCommitteeBillListReport',chamber:'S'},
  ]],
 ]},
 {title:'Date Inquiry Reports',by:'date',sections:[
  ['Bills',[
   {id:'dir-1',label:'All Bills',title:'All Bills'},
   {id:'dir-2',label:'Amended',title:'Bills Amended'},
   {id:'dir-3',label:'Introduced',title:'Bills Introduced'},
   {id:'dir-5',label:'Sent to the Governor',title:'Bills Sent to the Governor'},
   {id:'dir-6',label:'Became Public Acts',title:'Bills That Became Public Acts'},
   {id:'dir-7',label:'Vetoed',title:'Bills Vetoed'},
   {id:'dir-19',label:'Tabled',title:'Bills Tabled'},
   {id:'dir-8',label:'Passed the House',title:'Bills Passed the House'},
   {id:'dir-9',label:'Passed the Senate',title:'Bills Passed the Senate'},
   {id:'dir-4',label:'Passed Both Houses',title:'Bills Passed Both Houses'},
   {id:'dir-10',label:'Out of Committee',title:'Bills Out of Committee'},
   {id:'dir-37',label:'Out of House Committees',title:'Bills Out of House Committees'},
   {id:'dir-38',label:'Out of Senate Committees',title:'Bills Out of Senate Committees'},
   {id:'dir-11',label:'Advanced to Third Reading',title:'Bills Advanced to Third Reading'},
   {id:'dir-24',label:'House Bills with Filed Amendments',title:'House Bills with Filed Amendments'},
   {id:'dir-25',label:'Senate Bills with Filed Amendments',title:'Senate Bills with Filed Amendments'},
   {id:'dir-12',label:'On Concurrence',title:'Bills on Concurrence'},
   {id:'dir-13',label:'On Non-Concurrence',title:'Bills on Non-Concurrence'},
  ]],
  ['Conference Committee Adopted',[
   {id:'dir-16',label:'House',title:'Conference Comm. Adopted - House'},
   {id:'dir-17',label:'Senate',title:'Conference Comm. Adopted - Senate'},
   {id:'dir-18',label:'Both Houses',title:'Conference Comm. Adopted - Both Houses'},
  ]],
  ['Public Acts',[
   {id:'dir-31',label:'By Effective Date',title:'Public Acts By Effective Date'},
  ]],
  ['Amendments',[
   {id:'dir-14',label:'House Recedes from House Amendments',title:'House Recedes from House Amendments'},
   {id:'dir-15',label:'Senate Recedes from Senate Amendments',title:'Senate Recedes from Senate Amendments'},
   {id:'dir-21',label:'Amendments Tabled',title:'Amendments Tabled'},
   {id:'dir-26',label:'Senate Amendments Adopted',title:'Senate Amendments Adopted'},
   {id:'dir-27',label:'House Amendments Adopted',title:'House Amendments Adopted'},
  ]],
  ['Session',[
   {id:'dcl-1',label:'Regular Session House Calendar',title:'Regular Session House Calendar'},
   {id:'dcl-2',label:'Regular Session Senate Calendar',title:'Regular Session Senate Calendar'},
  ]],
  ['Other',[
   {id:'dir-20',label:'Legislative Notes Filed',title:'Legislative Notes Filed'},
  ]],
 ]},
 {title:'Date Range Reports',by:'range',sections:[
  ['Senate',[
   {id:'dir-22',label:'Senate Amendments Filed',title:'Senate Amendments Filed'},
   {id:'dir-29',label:'Senate Amendments Filed (w/ Synopsis)',title:'Senate Amendments Filed with Synopsis'},
  ]],
  ['House',[
   {id:'dir-23',label:'House Amendments Filed',title:'House Amendments Filed'},
   {id:'dir-35',label:'House Amendments Filed For Committee',title:'House Committee Amendments Filed'},
   {id:'dir-28',label:'House Amendments Filed (w/ Synopsis)',title:'House Amendments Filed with Synopsis'},
   {id:'dir-36',label:'House Amendments Filed For Committee (w/ Synopsis)',title:'House Committee Amendments Filed with Synopsis'},
  ]],
 ]},
 {title:'Standing Reports Updated Periodically Throughout The Day',sections:[
  ['Bill Synopsis',[
   {id:'bill-synopsis-all-introduced-bills-with-last-action-cumulative',label:'Introduced Bills With Last Action (Cumulative)',title:'Introduced Bills With Last Action (Cumulative)',file:'Bill Synopsis-All Introduced Bills-with Last Action-Cumulative.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-cumulative-first-year',label:'Introduced Bills With Last Action ({first})',title:'Introduced Bills With Last Action ({first})',file:'Bill Synopsis-All Introduced Bills-with Last Action-Cumulative1styear.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-cumulative-second-year',label:'Introduced Bills With Last Action ({second})',title:'Introduced Bills With Last Action ({second})',file:'Bill Synopsis-All Introduced Bills-with Last Action-Cumulative2ndyear.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-monday',label:'Introduced Bills With Last Action - Monday',title:'Introduced Bills With Last Action - Monday',file:'Bill Synopsis-All Introduced Bills-with Last Action-Monday.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-tuesday',label:'Introduced Bills With Last Action - Tuesday',title:'Introduced Bills With Last Action - Tuesday',file:'Bill Synopsis-All Introduced Bills-with Last Action-Tuesday.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-wednesday',label:'Introduced Bills With Last Action - Wednesday',title:'Introduced Bills With Last Action - Wednesday',file:'Bill Synopsis-All Introduced Bills-with Last Action-Wednesday.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-thursday',label:'Introduced Bills With Last Action - Thursday',title:'Introduced Bills With Last Action - Thursday',file:'Bill Synopsis-All Introduced Bills-with Last Action-Thursday.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-friday',label:'Introduced Bills With Last Action - Friday',title:'Introduced Bills With Last Action - Friday',file:'Bill Synopsis-All Introduced Bills-with Last Action-Friday.pdf'},
   {id:'bill-synopsis-all-introduced-bills-with-last-action-weekly',label:'Introduced Bills With Last Action - Weekly',title:'Introduced Bills With Last Action - Weekly',file:'Bill Synopsis-All Introduced Bills-with Last Action-Weekly.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-cumulative',label:'All Bills Passed Both Houses With Last Action (Cumulative)',title:'All Bills Passed Both Houses With Last Action (Cumulative)',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Cumulative.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-cumulative-first-year',label:'All Bills Passed Both Houses With Last Action ({first})',title:'All Bills Passed Both Houses With Last Action ({first})',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Cumulative1styear.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-cumulative-second-year',label:'All Bills Passed Both Houses With Last Action ({second})',title:'All Bills Passed Both Houses With Last Action ({second})',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Cumulative2ndyear.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-monday',label:'All Bills Passed Both Houses With Last Action - Monday',title:'All Bills Passed Both Houses With Last Action - Monday',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Monday.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-tuesday',label:'All Bills Passed Both Houses With Last Action - Tuesday',title:'All Bills Passed Both Houses With Last Action - Tuesday',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Tuesday.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-wednesday',label:'All Bills Passed Both Houses With Last Action - Wednesday',title:'All Bills Passed Both Houses With Last Action - Wednesday',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Wednesday.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-thursday',label:'All Bills Passed Both Houses With Last Action - Thursday',title:'All Bills Passed Both Houses With Last Action - Thursday',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Thursday.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-friday',label:'All Bills Passed Both Houses With Last Action - Friday',title:'All Bills Passed Both Houses With Last Action - Friday',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Friday.pdf'},
   {id:'bill-synopsis-all-bills-passed-both-houses-with-last-action-weekly',label:'All Bills Passed Both Houses With Last Action - Weekly',title:'All Bills Passed Both Houses With Last Action - Weekly',file:'Bill Synopsis-All Bills Passed Both Houses-with Last Action-Weekly.pdf'},
   {id:'bills-by-sponsor-senate-r',label:'Senate Rep Sponsor',title:'Senate Republican Sponsors’ Bills with Synopsis',file:'Bills by Sponsor-Senate-R.pdf'},
   {id:'bills-by-sponsor-senate-d',label:'Senate Dem Sponsor',title:'Senate Democratic Sponsors’ Bills with Synopsis',file:'Bills by Sponsor-Senate-D.pdf'},
   {id:'bills-by-sponsor-house-r',label:'House Rep Sponsor',title:'House Republican Sponsors’ Bills with Synopsis',file:'Bills by Sponsor-House-R.pdf'},
   {id:'bills-by-sponsor-house-d',label:'House Dem Sponsor',title:'House Democratic Sponsors’ Bills with Synopsis',file:'Bills by Sponsor-House-D.pdf'},
   {id:'bills-in-opposite-chamber-with-synopsis-house',label:'House Bills In Senate',title:'House Bills In Senate with Synopsis',file:'Bills In Opposite Chamber-with Synopsis-House.pdf'},
   {id:'bills-in-opposite-chamber-with-synopsis-senate',label:'Senate Bills In House',title:'Senate Bills In House with Synopsis',file:'Bills In Opposite Chamber-with Synopsis-Senate.pdf'},
  ]],
  ['House',[
   {id:'dir-32',label:'Calendar Notes Requested',title:'House Calendar Notes Requested'},
   {id:'conference-committee-history-house',label:'Conference Committee History',title:'House Conference Committee History',file:'Conference Committee History-house.pdf'},
   {id:'committee-member-report-house',label:'Committee Member Report',title:'House Committee Member Report',file:'Committee Member Report-House.pdf'},
   {id:'committee-status-report-house',label:'Committee Status Report - Bill Order',title:'House Committee Status Report - Bill Order',file:'Committee Status Report-House.pdf'},
   {id:'committee-status-report-house-floor-action',label:'Committee Status Report - Floor Action Order',title:'House Committee Status Report - Floor Action Order',file:'Committee Status Report-House-FloorActionOnly.pdf'},
   {id:'legislation-in-committee-house',label:'Legislation Posted In Committees',title:'House Legislation Posted In Committees',file:'Legislation in Committee-House.pdf'},
   {id:'house-bills-in-senate',label:'House Bills In Senate',title:'House Bills In Senate',file:'House Bills in Senate.pdf'},
   {id:'sponsor-bill-listing-by-name-house',label:'Sponsor Bill Listing By Name',title:'House Sponsor Bill Listing By Name',file:'Sponsor Bill Listing By Name-House.pdf'},
  ]],
  ['Senate',[
   {id:'dir-33',label:'Calendar Notes Requested',title:'Senate Calendar Notes Requested'},
   {id:'conference-committee-history-senate',label:'Conference Committee History',title:'Senate Conference Committee History',file:'Conference Committee History-Senate.pdf'},
   {id:'committee-member-report-senate',label:'Committee Member Report',title:'Senate Committee Member Report',file:'Committee Member Report-Senate.pdf'},
   {id:'committee-status-report-senate',label:'Committee Status Report - Bill Order',title:'Senate Committee Status Report - Bill Order',file:'Committee Status Report-Senate.pdf'},
   {id:'committee-status-report-senate-floor-action',label:'Committee Status Report - Floor Action Order',title:'Senate Committee Status Report - Floor Action Order',file:'Committee Status Report-Senate-FloorActionOnly.pdf'},
   {id:'legislation-in-committee-senate',label:'Legislation Posted In Committees',title:'Senate Legislation Posted In Committees',file:'Legislation in Committee-Senate.pdf'},
   {id:'senate-bills-in-house',label:'Senate Bills In House',title:'Senate Bills In House',file:'Senate Bills in House.pdf'},
   {id:'sponsor-bill-listing-by-name-senate',label:'Sponsor Bill Listing By Name',title:'Senate Sponsor Bill Listing By Name',file:'Sponsor Bill Listing By Name-Senate.pdf'},
  ]],
  ['Other',[
   {id:'dir-34',label:'House Motions Filed',title:'House Motions Filed'},
  ]],
  ['Status Of Bills',[
   {id:'status-of-bills-cumulative',label:'Cumulative',title:'Status of Bills (cumulative)',file:'Status of Bills-Cumulative.pdf'},
   {id:'status-of-bills-cumulative-first-year',label:'1st Year ({first})',title:'Status of Bills ({first})',file:'Status of Bills-Cumulative1styear.pdf'},
   {id:'status-of-bills-cumulative-second-year',label:'2nd Year ({second})',title:'Status of Bills ({second})',file:'Status of Bills-Cumulative2ndyear.pdf'},
   {id:'status-of-bills-monday',label:'Monday',title:'Status of Bills – Monday',file:'Status of Bills-Monday.pdf'},
   {id:'status-of-bills-tuesday',label:'Tuesday',title:'Status of Bills – Tuesday',file:'Status of Bills-Tuesday.pdf'},
   {id:'status-of-bills-wednesday',label:'Wednesday',title:'Status of Bills – Wednesday',file:'Status of Bills-Wednesday.pdf'},
   {id:'status-of-bills-thursday',label:'Thursday',title:'Status of Bills – Thursday',file:'Status of Bills-Thursday.pdf'},
   {id:'status-of-bills-friday',label:'Friday',title:'Status of Bills – Friday',file:'Status of Bills-Friday.pdf'},
   {id:'status-of-bills-weekly',label:'Weekly',title:'Status of Bills – Weekly',file:'Status of Bills-Weekly.pdf'},
  ]],
  ['Public Acts',[
   {id:'public-acts',label:'Public Acts Report',title:'Public Acts Report',file:'Public Acts.pdf'},
   {id:'public-acts-by-effective-date',label:'Public Acts By Effective Date (Cumulative)',title:'Public Acts By Effective Date (Cumulative)',file:'Public Acts by Effective Date.pdf'},
   {id:'public-acts-syn',label:'Public Acts Synopsis',title:'Public Acts Synopsis',file:'Public Acts Syn.pdf'},
  ]],
  ['Both Chambers',[
   {id:'bills-amended-by-sponsor',label:'Bills Amended By Name',title:'Bills Amended By Name',file:'Bills Amended By Sponsor.pdf'},
   {id:'bills-in-conference-committee-stage',label:'Bills in Conference Committee Stage',title:'Bills in Conference Committee Stage',file:'Bills in Conference Committee Stage.pdf'},
   {id:'bills-in-opposite-chamber-with-description',label:'Description Of Bills In Opposite Chamber',title:'Description Of Bills In Opposite Chamber',file:'Bills In Opposite Chamber-with Description.pdf'},
   {id:'members-committee-listing',label:'Member\'s Committee Listing',title:'Member\'s Committee Listing',file:'Members Committee Listing.pdf'},
  ]],
 ]},
];
// The two sponsor inquiry lists take ILGA up to 30 seconds to build, so they are saved too.
export const savedInquiries=['bills-by-senate-sponsor','bills-by-house-sponsor'];
// These are shown as one list of bills, and each bill opens to its synopsis.
export const openingReports=['bills-in-opposite-chamber-with-synopsis-house','bills-in-opposite-chamber-with-synopsis-senate'];
// ILGA keeps these for the 93rd through 103rd General Assemblies, and none for earlier ones.
export const archivedReports=[
 ['status-of-bills-cumulative','Status of Bills - Cumulative','{th}Status of Bills-Cumulative.pdf'],
 ['sponsor-bill-listing-by-name-senate','Senate Sponsor’s Bills','{th}Sponsor Bill Listing By Name-Senate.pdf'],
 ['sponsor-bill-listing-by-name-house','House Sponsor’s Bills','{th}Sponsor Bill Listing By Name-House.pdf'],
 ['public-acts-by-effective-date','Public Acts by Effective Date - Cumulative','{th}Public Acts by Effective Date.pdf'],
 ['committee-status-report-senate','Senate Committee Status Report','{th}Committee Status Report - Senate.pdf'],
 ['committee-status-report-house','House Committee Status Report','{th}Committee Status Report - House.pdf'],
 ['member-votes','Member Vote Detail','{ga}MemberVotes.csv'],
];
export const firstArchivedReports=93;
const all=new Map();
for(const g of reportGroups)for(const [section,items] of g.sections)for(const item of items)all.set(item.id,{...item,section,group:g.title,by:g.by||(/^(?:dir)-/.test(item.id)?'date':null)});
export const reportById=id=>all.get(id)||null;
export const allReports=()=>[...all.values()];
export const ordinal=n=>n+(n%100>10&&n%100<14?'th':({1:'st',2:'nd',3:'rd'})[n%10]||'th');
// The 104th General Assembly covers 2025 and 2026.
export const assemblyYears=ga=>[2025+(ga-104)*2,2026+(ga-104)*2];
export const yearLabels=(text,ga)=>text.replace('{first}',assemblyYears(ga)[0]).replace('{second}',assemblyYears(ga)[1]);
