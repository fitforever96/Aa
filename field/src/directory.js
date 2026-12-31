// Reviewed public leads. Match the record AND the location to avoid crossing tenants.
// checked is the review date. Source dates are only included where a publication date is known.
// Team listings support a public role only. Never present purchase authority as established.
(() => {
  'use strict';
  const source = (title, url, date) => date ? {title,url,date} : {title,url};
  const contact = (kind, value, scope, label, ...sources) => ({kind,value,scope,label,sources});
  const web = (scope, label, page, ...more) => contact('website', page.url, scope, label, page, ...more);
  const person = (name, role, scope, ...sources) => ({name,role,scope,sources});
  const checked = '2026-12-31';

  const cream = source('C.F. Burger Creamery • 2023 leadership announcement','https://cfburger.com/c-f-burger-creamery-recognized-as-a-top-workplace-by-detroit-free-press/');
  const creamAddress = source('GLIC+FFA • Creamery address and phone','https://www.glicffa.com/suppliers-directory/');
  const creamForm = source('C.F. Burger Creamery • Contact form','https://cfburger.com/contact/');

  const club = source('Detroit City FC • Team office','https://www.detcityfc.com/club/contact-us/');
  const frontOffice = source('Detroit City FC • Front office staff','https://www.detcityfc.com/club/front-office/');
  const venue = source('Michigan Treasury • DCFC stadium parcels','https://www.michigan.gov/treasury/-/media/Project/Websites/treasury/BLGSS/PSD_CSD/Commercial-Facilities-Exemption/2025/Commercial-Facilities-Activity-Report-2025.pdf#page=1');

  const epic = source('EPIC Health • General inquiries','https://epichs.org/contact-us/');
  const epicProject = source('EPIC Health • Davison project application','https://pub-detroitmi.escribemeetings.com/filestream.ashx?DocumentId=226831#page=3','2025-05-07');
  const epicTeam = source('EPIC Health • Leadership','https://epichs.org/leadership/');

  const factory = source('LuxWall • Detroit factory location and company contacts','https://www.luxwall.com/contact/');
  const project = source('LuxWall • Announced Detroit factory size','https://www.luxwall.com/resources/news/luxwall-showcases-preview-of-detroit-factory-as-a-catalyst-for-manufacturing-innovation-and-community-growth/','2025-10-22');
  const leadership = source('LuxWall • Company leadership announcement','https://www.luxwall.com/resources/news/luxwall-transparent-insulation-becomes-first-vacuum-insulation-technology-available-for-use-in-structural-silicone-glazing-facade-systems-and-applications/','2026-05-12');

  const mack = source('Chick-fil-A • Mack Avenue operator and phone','https://www.chick-fil-a.com/locations/mi/mack-ave-detroit-mi');
  const opening = source('Chick-fil-A • Detroit operator announcement','https://www.chick-fil-a.com/press-room/announcing-chick-fil-a-mack-ave','2025-11-06');

  const hospital = source('DMC • Harper University Hospital','https://www.dmc.org/locations/detail/dmc-harper-university-hospital');
  const dmc = source('DMC • Executive management','https://www.dmc.org/about/executive-management-team');

  const grounded = source('Grounded • Company inquiries','https://groundedevs.com/text-grounded');
  const groundedCity = source('City of Detroit • Grounded facility opening','https://detroitmi.gov/news/grounded-stays-and-grows-detroit-mayor-and-degc-celebrate-ev-makers-official-grand-opening','2026-09-08');
  const groundedFactory = source('Grounded • New manufacturing facility','https://groundedevs.com/post/grounded-secures-5m-seed-round-opens-50000-sq-ft-manufacturing-facility','2026-08-18');

  const nomad = source('Visit Detroit • NoMad Detroit listing','https://visitdetroit.com/directory/nomad-detroit-full-service-hotel/');
  const nomadBrand = source('Hilton • NoMad hotel locations','https://www.hilton.com/en/brands/nomad-hotels/');
  const nomadTeam = source('Hospitality Interiors • Hotel general manager appointment','https://www.hospitality-interiors.net/news/nomad-appoints-three-new-general-managers/','2026-10-05');

  window.PSDirectory = [
    {
      id:'det-permit-BLD2026-01936', address:'8101 Greenfield, Detroit, MI 48228', name:'C.F. Burger Creamery', checked,
      contacts:[
        contact('phone','313-584-4040','site','Creamery office',creamAddress,cream),
        web('organization','Company contact form',creamForm)
      ],
      decisionMakers:[
        person('Tom Angott','VP of Manufacturing and Plant Manager (2023 listing)','organization',cream)
      ],
      areas:[],
      suggestedRoles:['Plant quality manager','Sanitation manager']
    },
    {
      id:'det-permit-BLD2026-00958', address:'2401 20th St, Detroit, MI 48216', name:'AlumniFi Field', aliases:['Detroit City FC'], checked,
      contacts:[
        contact('phone','313-656-2480','organization','Detroit City FC team office',club,venue),
        contact('email','info@detcityfc.com','organization','Detroit City FC inquiries',club),
        web('organization','Detroit City FC contact page',club)
      ],
      decisionMakers:[
        person('Evan Lewandowski','Stadium project manager, Detroit City FC','site',frontOffice,venue),
        person('Daniel Davies','Facilities maintenance and improvements manager, Detroit City FC','organization',frontOffice)
      ],
      areas:[],
      suggestedRoles:['Venue operations director','OVG Hospitality site lead']
    },
    {
      id:'det-permit-BLD2025-02769', address:'4306 E Davison St, Detroit, MI 48212', name:'EPIC Health • Davison project', aliases:['EPIC Health'], checked,
      contacts:[
        contact('phone','248-336-4000','organization','EPIC Health main line',epic,epicProject),
        contact('email','wecare@epichs.org','organization','EPIC Health general inquiries',epic),
        web('organization','EPIC Health contact form',epic)
      ],
      decisionMakers:[
        person('Theresa Foggio','Central project management officer, EPIC Health','organization',epicTeam,epicProject)
      ],
      // The application includes an old building and proposed plans across multiple parcels.
      areas:[],
      suggestedRoles:['Medical office project lead','Facilities manager']
    },
    {
      id:'det-permit-BLD2026-00801', address:'6701 W Fort St, Detroit, MI 48209', name:'LuxWall • Detroit Factory 2', aliases:['LuxWall'], checked,
      contacts:[
        contact('phone','888-229-1039','organization','LuxWall main line',factory),
        contact('email','info@luxwall.com','organization','LuxWall general inquiries',factory),
        web('organization','LuxWall locations',factory)
      ],
      decisionMakers:[
        person('Scott Thomsen','Founder and CEO, LuxWall','organization',leadership,project)
      ],
      areas:[{sqft:276000,label:'Announced factory area',kind:'building',planned:true,sources:[project,factory]}],
      suggestedRoles:['Factory startup manager','Plant facilities manager']
    },
    {
      id:'det-inspection-51624735', address:'17761 MACK AVE, Detroit, MI 48224', name:'Chick-fil-A Mack Ave', aliases:['Chick-fil-A'], checked,
      contacts:[
        contact('phone','313-767-3274','site','Mack Avenue restaurant',mack),
        web('site','Restaurant location',mack)
      ],
      decisionMakers:[
        person('Manda Taylor','Local owner and operator','site',mack,opening)
      ],
      areas:[],
      suggestedRoles:['Restaurant general manager','Food safety lead']
    },
    {
      id:'det-permit-BLD2026-01949', address:'3990 John R St, Detroit, MI 48201', name:'DMC Harper University Hospital', checked,
      contacts:[
        contact('phone','313-745-8040','site','Hospital switchboard',hospital),
        web('site','Hospital directory',hospital)
      ],
      decisionMakers:[
        person('Tommy Tran','Group chief operating officer, DMC','organization',dmc)
      ],
      areas:[],
      suggestedRoles:['Environmental services director','Facilities procurement manager']
    },
    {
      id:'mi-grounded-fort', address:'4617 W Fort St, Detroit, MI', name:'Grounded', checked,
      contacts:[
        contact('email','info@groundedrvs.com','organization','Grounded business inquiries',grounded,groundedCity),
        web('organization','Grounded inquiry options',grounded)
      ],
      decisionMakers:[
        person('Sam Shapiro','Founder and CEO, Grounded','organization',groundedFactory,groundedCity)
      ],
      areas:[{sqft:50000,kind:'tenant',sources:[groundedCity,groundedFactory]}],
      suggestedRoles:['Manufacturing operations manager','Plant facilities manager']
    },
    {
      id:'mi-nomad-michigan-central', address:'2001 15th St, Detroit, MI', name:'NoMad Detroit Michigan Central', checked,
      contacts:[
        contact('phone','313-380-7000','site','NoMad Detroit hotel listing',nomad),
        web('organization','Hilton • NoMad locations',nomadBrand)
      ],
      decisionMakers:[
        person('Jason Deibler-Love','General manager, NoMad Detroit Michigan Central','site',nomadTeam,nomad)
      ],
      // Meeting-room area is not the hotel's total floor area.
      areas:[],
      suggestedRoles:['Director of engineering','Executive housekeeper']
    }
  ];
})();
