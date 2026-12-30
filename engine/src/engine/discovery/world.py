"""The countries, regions and main cities a posting may name, as one plain table.

A line is `name | ISO code | area | other names | cities`. City names that are also
everyday words ("Nice", "Reading", "Mobile") are left out: a missed city is unclear, a
wrong one would hide a job.
"""

_TABLE = """
Algeria|DZ|north africa||algiers
Angola|AO|southern africa||luanda
Benin|BJ|west africa||cotonou
Botswana|BW|southern africa||gaborone
Burkina Faso|BF|west africa||ouagadougou
Burundi|BI|east africa||bujumbura
Cameroon|CM|central africa||douala,yaounde
Cape Verde|CV|west africa|cabo verde|
Central African Republic|CF|central africa||
Chad|TD|central africa||
Comoros|KM|east africa||
Congo|CG|central africa|republic of the congo|brazzaville
DR Congo|CD|central africa|democratic republic of the congo,congo kinshasa,drc|kinshasa,lubumbashi,goma
Djibouti|DJ|east africa||
Egypt|EG|north africa||cairo,alexandria,giza
Equatorial Guinea|GQ|central africa||
Eritrea|ER|east africa||asmara
Eswatini|SZ|southern africa|swaziland|
Ethiopia|ET|east africa||addis ababa
Gabon|GA|central africa||libreville
Gambia|GM|west africa||banjul
Ghana|GH|west africa||accra,kumasi,tamale
Guinea|GN|west africa||conakry
Guinea-Bissau|GW|west africa||
Ivory Coast|CI|west africa|cote d ivoire|abidjan
Kenya|KE|east africa||nairobi,mombasa,kisumu,nakuru,eldoret,thika,nyeri,kiambu,naivasha,malindi,machakos,meru,kikuyu,kitale,garissa,nyahururu,nanyuki,kakamega,kisii,kericho,ruiru
Lesotho|LS|southern africa||maseru
Liberia|LR|west africa||monrovia
Libya|LY|north africa||tripoli,benghazi
Madagascar|MG|southern africa||antananarivo
Malawi|MW|southern africa||lilongwe,blantyre
Mali|ML|west africa||bamako
Mauritania|MR|west africa||nouakchott
Mauritius|MU|southern africa||port louis
Morocco|MA|north africa||casablanca,rabat,marrakesh,marrakech,tangier
Mozambique|MZ|southern africa||maputo
Namibia|NA|southern africa||windhoek
Niger|NE|west africa||niamey
Nigeria|NG|west africa||lagos,abuja,ibadan,kano,port harcourt,enugu,benin city,kaduna,abeokuta
Rwanda|RW|east africa||kigali
Sao Tome and Principe|ST|central africa||
Senegal|SN|west africa||dakar
Seychelles|SC|east africa||
Sierra Leone|SL|west africa||freetown
Somalia|SO|east africa||mogadishu,hargeisa
South Africa|ZA|southern africa||johannesburg,pretoria,durban,cape town,stellenbosch,port elizabeth,gqeberha,centurion,sandton,midrand
South Sudan|SS|east africa||juba
Sudan|SD|north africa||khartoum
Tanzania|TZ|east africa||dodoma,arusha,zanzibar,mwanza,dar es salaam
Togo|TG|west africa||lome
Tunisia|TN|north africa||tunis
Uganda|UG|east africa||kampala,entebbe,jinja,gulu,mbarara
Zambia|ZM|southern africa||lusaka,ndola,kitwe
Zimbabwe|ZW|southern africa||harare,bulawayo
Albania|AL|europe||tirana
Andorra|AD|europe||
Armenia|AM|europe asia||yerevan
Austria|AT|europe eu dach||vienna,wien,graz,salzburg,linz,innsbruck
Azerbaijan|AZ|europe asia||baku
Belarus|BY|europe||minsk
Belgium|BE|europe eu benelux||brussels,bruxelles,antwerp,ghent,leuven
Bosnia and Herzegovina|BA|europe balkans|bosnia|sarajevo
Bulgaria|BG|europe eu balkans||sofia,plovdiv,varna
Croatia|HR|europe eu balkans||zagreb
Cyprus|CY|europe eu||nicosia,limassol,larnaca
Czechia|CZ|europe eu|czech republic|prague,praha,brno,ostrava
Denmark|DK|europe eu nordics||copenhagen,aarhus,odense
Estonia|EE|europe eu baltics||tallinn,tartu
Finland|FI|europe eu nordics||helsinki,espoo,tampere
France|FR|europe eu||paris,lyon,marseille,toulouse,bordeaux,nantes,lille,montpellier,strasbourg,grenoble
Georgia|GE|europe asia||tbilisi,batumi
Germany|DE|europe eu dach|deutschland|berlin,munich,munchen,hamburg,cologne,koln,frankfurt,stuttgart,dusseldorf,leipzig,dresden,nuremberg,hanover,hannover,bremen,karlsruhe,mannheim,bonn
Greece|GR|europe eu balkans||athens,thessaloniki
Hungary|HU|europe eu||budapest,debrecen
Iceland|IS|europe nordics||reykjavik
Ireland|IE|europe eu|republic of ireland|dublin,galway,limerick
Italy|IT|europe eu|italia|rome,roma,milan,milano,turin,torino,bologna,naples,florence
Kosovo|XK|europe balkans||pristina
Latvia|LV|europe eu baltics||riga
Liechtenstein|LI|europe||
Lithuania|LT|europe eu baltics||vilnius,kaunas
Luxembourg|LU|europe eu benelux||
Malta|MT|europe eu||valletta,sliema
Moldova|MD|europe||chisinau
Monaco|MC|europe||
Montenegro|ME|europe balkans||podgorica
Netherlands|NL|europe eu benelux|holland,the netherlands|amsterdam,rotterdam,the hague,den haag,utrecht,eindhoven,groningen,delft
North Macedonia|MK|europe balkans|macedonia|skopje
Norway|NO|europe nordics||oslo,bergen,trondheim,stavanger
Poland|PL|europe eu|polska|warsaw,warszawa,krakow,cracow,wroclaw,gdansk,poznan,katowice,lodz
Portugal|PT|europe eu||lisbon,lisboa,porto,braga,coimbra
Romania|RO|europe eu||bucharest,cluj,cluj napoca,timisoara,iasi,brasov
Russia|RU|europe asia|russian federation|moscow,saint petersburg,st petersburg
San Marino|SM|europe||
Serbia|RS|europe balkans||belgrade,novi sad
Slovakia|SK|europe eu||bratislava,kosice
Slovenia|SI|europe eu balkans||ljubljana,maribor
Spain|ES|europe eu|espana|madrid,barcelona,valencia,seville,sevilla,malaga,bilbao,zaragoza
Sweden|SE|europe eu nordics||stockholm,gothenburg,goteborg,malmo,uppsala
Switzerland|CH|europe dach||zurich,geneva,basel,lausanne,bern,zug,lugano
Turkey|TR|europe middle east|turkiye|istanbul,ankara,izmir
Ukraine|UA|europe||kyiv,kiev,lviv,kharkiv,odesa,dnipro
United Kingdom|GB|europe|great britain,britain,england,scotland,wales,northern ireland,uk|london,manchester,birmingham,edinburgh,glasgow,bristol,leeds,liverpool,cambridge,oxford,cardiff,belfast,sheffield,nottingham,newcastle upon tyne,brighton
Bahrain|BH|middle east gulf||manama
Iran|IR|middle east||tehran
Iraq|IQ|middle east||baghdad,erbil
Israel|IL|middle east||tel aviv,jerusalem,haifa,herzliya
Jordan|JO|middle east||amman
Kuwait|KW|middle east gulf||
Lebanon|LB|middle east||beirut
Oman|OM|middle east gulf||muscat
Palestine|PS|middle east||ramallah,gaza
Qatar|QA|middle east gulf||doha
Saudi Arabia|SA|middle east gulf|ksa|riyadh,jeddah,dammam
Syria|SY|middle east||damascus
United Arab Emirates|AE|middle east gulf|uae|dubai,abu dhabi,sharjah
Yemen|YE|middle east||sanaa
Afghanistan|AF|asia south asia||kabul
Bangladesh|BD|asia south asia||dhaka,chittagong,sylhet
Bhutan|BT|asia south asia||thimphu
Brunei|BN|asia southeast asia||
Cambodia|KH|asia southeast asia||phnom penh
China|CN|asia east asia||beijing,shanghai,shenzhen,guangzhou,hangzhou,chengdu
Hong Kong|HK|asia east asia||
India|IN|asia south asia|bharat|mumbai,bombay,delhi,new delhi,bengaluru,bangalore,hyderabad,chennai,pune,kolkata,ahmedabad,gurgaon,gurugram,noida,jaipur,kochi,indore,chandigarh,coimbatore,lucknow,trivandrum,thiruvananthapuram,karnataka,maharashtra,telangana,tamil nadu,kerala,gujarat
Indonesia|ID|asia southeast asia||jakarta,surabaya,bandung,bali,yogyakarta
Japan|JP|asia east asia||tokyo,osaka,kyoto,yokohama,fukuoka
Kazakhstan|KZ|asia central asia||almaty,astana
Kyrgyzstan|KG|asia central asia||bishkek
Laos|LA|asia southeast asia||vientiane
Macau|MO|asia east asia|macao|
Malaysia|MY|asia southeast asia||kuala lumpur,penang,johor bahru,petaling jaya,selangor
Maldives|MV|asia south asia||
Mongolia|MN|asia east asia||ulaanbaatar
Myanmar|MM|asia southeast asia|burma|yangon
Nepal|NP|asia south asia||kathmandu,pokhara
North Korea|KP|asia east asia||
Pakistan|PK|asia south asia||karachi,lahore,islamabad,rawalpindi,faisalabad,peshawar
Philippines|PH|asia southeast asia|the philippines|manila,metro manila,cebu,davao,quezon city,makati,taguig,pasig
Singapore|SG|asia southeast asia||
South Korea|KR|asia east asia|korea,republic of korea|seoul,busan
Sri Lanka|LK|asia south asia||colombo,kandy
Taiwan|TW|asia east asia||taipei
Tajikistan|TJ|asia central asia||
Thailand|TH|asia southeast asia||bangkok,chiang mai,phuket
Timor-Leste|TL|asia southeast asia|east timor|
Turkmenistan|TM|asia central asia||
Uzbekistan|UZ|asia central asia||tashkent
Vietnam|VN|asia southeast asia|viet nam|hanoi,ho chi minh city,ho chi minh,saigon,da nang
Australia|AU|oceania anz||sydney,melbourne,brisbane,perth,adelaide,canberra,hobart,gold coast,new south wales,queensland
Fiji|FJ|oceania||suva
New Zealand|NZ|oceania anz||auckland,wellington,christchurch
Papua New Guinea|PG|oceania||port moresby
Samoa|WS|oceania||
Canada|CA|north america americas||toronto,vancouver,montreal,ottawa,calgary,edmonton,winnipeg,quebec,waterloo,halifax,ontario,british columbia,alberta,manitoba,nova scotia,saskatchewan
United States|US|north america americas|united states of america,usa,america|new york,new york city,nyc,san francisco,sf bay area,bay area,los angeles,seattle,boston,chicago,austin,denver,atlanta,miami,dallas,houston,san diego,san jose,philadelphia,portland,phoenix,washington dc,palo alto,mountain view,menlo park,brooklyn,minneapolis,detroit,nashville,salt lake city,raleigh,pittsburgh,san mateo
Mexico|MX|north america latin america americas||mexico city,ciudad de mexico,cdmx,guadalajara,monterrey,tijuana
Belize|BZ|latin america central america americas||
Costa Rica|CR|latin america central america americas||
Cuba|CU|latin america caribbean americas||havana
Dominican Republic|DO|latin america caribbean americas||santo domingo
El Salvador|SV|latin america central america americas||san salvador
Guatemala|GT|latin america central america americas||
Haiti|HT|latin america caribbean americas||port au prince
Honduras|HN|latin america central america americas||tegucigalpa
Jamaica|JM|latin america caribbean americas||montego bay
Nicaragua|NI|latin america central america americas||managua
Panama|PA|latin america central america americas||
Puerto Rico|PR|latin america caribbean americas||san juan
Bahamas|BS|caribbean americas||nassau
Barbados|BB|caribbean americas||bridgetown
Trinidad and Tobago|TT|caribbean americas|trinidad|port of spain
Argentina|AR|latin america south america americas||buenos aires,cordoba,rosario,mendoza
Bolivia|BO|latin america south america americas||la paz
Brazil|BR|latin america south america americas|brasil|sao paulo,rio de janeiro,belo horizonte,curitiba,porto alegre,brasilia,recife,florianopolis,fortaleza,campinas
Chile|CL|latin america south america americas||santiago,valparaiso
Colombia|CO|latin america south america americas||bogota,medellin,cali,barranquilla
Ecuador|EC|latin america south america americas||quito,guayaquil
Guyana|GY|south america caribbean americas||
Paraguay|PY|latin america south america americas||asuncion
Peru|PE|latin america south america americas||lima,arequipa
Suriname|SR|south america caribbean americas||paramaribo
Uruguay|UY|latin america south america americas||montevideo
Venezuela|VE|latin america south america americas||caracas
"""  # noqa: E501

_AREAS = (
    "north africa",
    "west africa",
    "east africa",
    "central africa",
    "southern africa",
    "europe",
    "eu",
    "dach",
    "benelux",
    "nordics",
    "baltics",
    "balkans",
    "middle east",
    "gulf",
    "south asia",
    "southeast asia",
    "east asia",
    "central asia",
    "asia",
    "oceania",
    "anz",
    "north america",
    "latin america",
    "central america",
    "south america",
    "caribbean",
    "americas",
)

# Country name -> its ISO code; every name or city, folded -> its country.
CODES: dict[str, str] = {}
NAMES: dict[str, str] = {}
CITIES: dict[str, str] = {}
AREAS: dict[str, frozenset[str]] = {}


def _read() -> None:
    areas: dict[str, set[str]] = {a: set() for a in _AREAS}
    for line in _TABLE.strip().splitlines():
        name, code, inside, others, cities = line.split("|")
        CODES[name] = code
        NAMES[name.casefold().replace("-", " ")] = name
        NAMES.update({o: name for o in others.split(",") if o})
        CITIES.update({c: name for c in cities.split(",") if c})
        left = f" {inside} "
        # Longest first, so "southeast asia" is not also read as "east asia".
        for area in sorted(_AREAS, key=len, reverse=True):
            if f" {area} " in left:
                areas[area].add(name)
                left = left.replace(f" {area} ", "  ")
    africa = {c for a in _AREAS if a.endswith("africa") for c in areas[a]}
    asia = {c for a in _AREAS if a.endswith("asia") for c in areas[a]}
    areas["americas"] |= areas["north america"] | areas["latin america"]
    areas["south america"] -= {"Mexico"}
    whole = {
        **areas,
        "asia": asia,
        "africa": africa,
        "sub saharan africa": africa - areas["north africa"],
        "emea": africa | areas["europe"] | areas["middle east"],
        "mena": areas["north africa"] | areas["middle east"],
        "apac": asia | areas["oceania"],
        "eea": areas["eu"] | {"Norway", "Iceland", "Liechtenstein"},
        "cee": areas["balkans"]
        | areas["baltics"]
        | {"Poland", "Czechia", "Slovakia", "Hungary", "Romania", "Ukraine", "Moldova"},
    }
    AREAS.update({k: frozenset(v) for k, v in whole.items()})
    for same, area in (
        ("african", "africa"),
        ("sub saharan", "sub saharan africa"),
        ("eastern africa", "east africa"),
        ("western africa", "west africa"),
        ("european", "europe"),
        ("european union", "eu"),
        ("european economic area", "eea"),
        ("eastern europe", "cee"),
        ("central and eastern europe", "cee"),
        ("nordic", "nordics"),
        ("scandinavia", "nordics"),
        ("gcc", "gulf"),
        ("asia pacific", "apac"),
        ("south east asia", "southeast asia"),
        ("latam", "latin america"),
        ("australia and new zealand", "anz"),
    ):
        AREAS[same] = AREAS[area]


_read()

EAST_AFRICA = AREAS["east africa"]
AFRICA = AREAS["africa"]

US_STATES = {
    "AL": "alabama", "AK": "alaska", "AZ": "arizona", "AR": "arkansas",
    "CA": "california", "CO": "colorado", "CT": "connecticut", "DE": "delaware",
    "FL": "florida", "GA": "georgia", "HI": "hawaii", "ID": "idaho",
    "IL": "illinois", "IN": "indiana", "IA": "iowa", "KS": "kansas",
    "KY": "kentucky", "LA": "louisiana", "ME": "maine", "MD": "maryland",
    "MA": "massachusetts", "MI": "michigan", "MN": "minnesota", "MS": "mississippi",
    "MO": "missouri", "MT": "montana", "NE": "nebraska", "NV": "nevada",
    "NH": "new hampshire", "NJ": "new jersey", "NM": "new mexico", "NY": "new york",
    "NC": "north carolina", "ND": "north dakota", "OH": "ohio", "OK": "oklahoma",
    "OR": "oregon", "PA": "pennsylvania", "RI": "rhode island",
    "SC": "south carolina", "SD": "south dakota", "TN": "tennessee", "TX": "texas",
    "UT": "utah", "VT": "vermont", "VA": "virginia", "WA": "washington",
    "WV": "west virginia", "WI": "wisconsin", "WY": "wyoming",
}  # fmt: skip
PROVINCES = {"ON", "BC", "QC", "AB", "MB", "SK", "NS", "NB"}
for _state in US_STATES.values():
    # "Georgia" alone is read as the country: a doubt never hides a job there.
    if _state not in NAMES:
        CITIES.setdefault(_state, "United States")
