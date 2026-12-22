-- S7+: identities belong to races, localized titles belong to editions.
-- Only the seasonal builder and the new-local-calendar path generate sectors.
begin;
set local application_name = 'seasonal-race-designs-s7';
set local lock_timeout = '750ms';
set local statement_timeout = '12s';

create table private.seasonal_race_names (
  slug text primary key,
  label text not null check (btrim(label) <> '' and public.uses_roman_alphabet_name(label))
);

-- Keep a fixed reference per race, not a second copy of each year's route.
create table private.seasonal_stage_baselines (
  race_id uuid not null references public.races(id) on delete cascade,
  stage_number smallint not null,
  distance_km numeric not null,
  stage_type text not null,
  profile_type text not null,
  profile_variant text,
  has_climb boolean not null,
  summit_only boolean not null,
  has_sprint boolean not null,
  has_gpm boolean not null,
  primary key (race_id, stage_number)
);
create table private.seasonal_race_editions (
  race_edition_id uuid primary key references public.race_editions(id) on delete cascade
);
revoke all on private.seasonal_race_names, private.seasonal_stage_baselines,
  private.seasonal_race_editions from public, anon, authenticated, service_role;

insert into private.seasonal_race_names (slug,label) values
  ('desert-pearl-classic', 'Durrat al-Khalīj'),
  ('tour-e-hindukush', 'Tour-e Hindukush'),
  ('kalldremi-i-beratit', 'Kalldrëmi i Beratit'),
  ('classique-des-routes-de-basalte', 'Garni – Geghard'),
  ('gp-de-la-pampa', 'Gran Premio de la Pampa'),
  ('patagonia-fin-del-mundo', 'Patagonia Fin del Mundo'),
  ('caminos-blancos-de-tandil', 'Caminos Blancos de Tandil'),
  ('cime-du-tyrol', 'Tiroler Gipfelpreis'),
  ('wachau-hugelklassik', 'Wachauer Hügelklassik'),
  ('southern-coast-tour', 'Southern Coast Tour'),
  ('circuit-de-la-neretva', 'Krug dolinom Neretve'),
  ('klasik-kamenih-brezuljaka', 'Klasik Kamenih Brežuljaka'),
  ('caribbean-trade-winds', 'Barbados Trade Winds'),
  ('grand-prix-de-la-meuse', 'Grand Prix de la Meuse'),
  ('couronne-des-ardennes', 'La Couronne des Ardennes'),
  ('doyenne-des-collines', 'Doyenne des Collines'),
  ('enfer-des-dunes', 'L''Enfer des Dunes'),
  ('traversee-des-flandres', 'La Traversée des Flandres'),
  ('criterium-de-namur', 'Critérium de Namur'),
  ('fleche-du-brabant', 'Flèche du Brabant'),
  ('kasseien-van-limburg', 'Kasseien van Limburg'),
  ('tour-des-provinces-belges', 'Tour des Provinces Belges'),
  ('boucle-des-rhodopes', 'Obikolka na Rodopite'),
  ('altiplano-boliviano', 'Altiplano Boliviano'),
  ('estrada-real-de-minas', 'Estrada Real de Minas'),
  ('volta-do-cerrado', 'Volta do Cerrado'),
  ('bahamas-island-classic', 'Eleuthera Island Sprint'),
  ('dragon-kingdom-tour', 'Tour of Druk Yul'),
  ('kalahari-regional-classic', 'Kgalagadi Classic'),
  ('tour-du-saint-laurent', 'Tour du Saint-Laurent'),
  ('tour-des-hautes-vallees', 'Tour des Hautes Vallées'),
  ('tour-des-horlogers-helvetiques', 'Tour des Horlogers Helvétiques'),
  ('classique-lagune-ebrie', 'Classique de la Lagune Ébrié'),
  ('andes-del-sur', 'Andes del Sur'),
  ('grand-prix-mont-cameroun', 'Grand Prix du Mont Cameroun'),
  ('route-de-pierre-du-the', 'Chámǎ Gǔdào'),
  ('vuelta-de-los-cafetales', 'Vuelta de los Cafetales'),
  ('clasica-de-barichara', 'Clásica de Barichara'),
  ('cordillera-challenge', 'Desafío de la Cordillera Central'),
  ('gran-premio-de-guanacaste', 'Gran Premio de Guanacaste'),
  ('clasica-empedrada-de-trinidad', 'Clásica Empedrada de Trinidad'),
  ('tour-de-la-voie-royale-de-boheme', 'Po Královské cestě'),
  ('prague-karlovy', 'Praha – Karlovy Vary'),
  ('bergpreis-im-harz', 'Bergpreis im Harz'),
  ('deutschland-regional-tour', 'Norddeutsche Tiefland-Rundfahrt'),
  ('rheinland-klassik', 'Rheinland-Klassiker'),
  ('sachsen-sprint', 'Sachsensprint an der Elbe'),
  ('ronde-du-jutland', 'Jyllands brosten'),
  ('klassik-el-aures', 'Sibāq al-Awrās'),
  ('ruta-de-los-volcanes', 'Ruta de los Volcanes'),
  ('tartu-munakiviklassik', 'Tartu Munakiviklassik'),
  ('baltic-cobbles', 'Läänemere munakivid'),
  ('criterium-du-nil', 'Kornīsh en-Nīl'),
  ('mur-de-catalogne', 'El Mur de Catalunya'),
  ('circuit-de-la-costa-brava', 'Circuit de la Costa Brava'),
  ('clasica-de-navarra', 'Clásica de Navarra'),
  ('gran-premio-de-murcia', 'Gran Premio de Murcia'),
  ('ruta-de-castilla', 'Ruta de Castilla'),
  ('ruta-de-los-pueblos-blancos', 'Ruta de los Pueblos Blancos'),
  ('trofeo-de-valencia', 'Trofeu de València'),
  ('tour-des-hauts-plateaux', 'Gondar – Semien – Lalibela'),
  ('jarvien-kierros', 'Järvien Kierros'),
  ('fiji-coral-coast-classic', 'Sigatoka Coral Coast Sprint'),
  ('circuit-des-fjords-feroiens', 'Kring føroysku firðirnar'),
  ('grand-prix-du-littoral', 'Le Grand Prix du Littoral'),
  ('boucle-de-l-hexagone', 'Boucle de l''Hexagone'),
  ('chronometre-de-l-ile', 'Chrono de l’île de Ré'),
  ('circuit-des-cevennes', 'Circuit des Cévennes'),
  ('grand-prix-de-bretagne', 'Grand Prix de Bretagne'),
  ('tour-des-lacs-d-auvergne', 'Tour des Lacs d’Auvergne'),
  ('trophee-des-chemins-d-armor', 'Trophée des Chemins d’Armor'),
  ('tour-of-the-pennines', 'Tour of the Pennines'),
  ('classique-du-caucase', 'Kavkasionis Tasi'),
  ('gold-coast-classic', 'Gold Coast Classic'),
  ('classique-du-peloponnese', 'Gýros tis Peloponnísou'),
  ('clasica-del-lago-atitlan', 'Clásica del Lago de Atitlán'),
  ('clasica-empedrada-de-antigua', 'Clásica Empedrada de Antigua'),
  ('classic-riviera-croate', 'Kvarnerska rivijera'),
  ('semaine-de-l-adriatique', 'Jadranski tjedan'),
  ('danube-classic', 'Duna-parti klasszikus'),
  ('tour-des-plaines', 'Alföldi körverseny'),
  ('gp-des-plaines-du-danube', 'Duna menti Nagydíj'),
  ('tour-des-volcans-du-pacifique', 'Jelajah Gunung Api Nusantara'),
  ('tour-des-highlands-de-donegal', 'Turas Dhún na nGall'),
  ('deccan-plateau-classic', 'Deccan Plateau Challenge'),
  ('tour-des-zagros', 'Tour-e Zagros'),
  ('aurora-borealis-tour', 'Norðurljósahringurinn'),
  ('classique-des-lacs', 'La Classica dei Laghi'),
  ('coppa-di-toscana', 'Coppa di Toscana'),
  ('giro-dell-appennino', 'Giro dell''Appennino'),
  ('strade-del-monferrato', 'Strade del Monferrato'),
  ('trofeo-del-veneto', 'Trofeo del Veneto'),
  ('kyoto-hills-classic', 'Kyōto Higashiyama'),
  ('tour-du-sakura', 'Sakura Meguri'),
  ('trophee-des-volcans', 'Kombe la Mlima Kenya'),
  ('ala-too-klassikasy', 'Ala-Too Klassikasy'),
  ('mekong-delta-tour', 'Kampong Cham – Stung Treng'),
  ('baekdusan-sunhwang-gyeongju', 'Paektusan Sunhwan Kyŏngju'),
  ('sprint-de-busan', 'Busan Seupeurinteu'),
  ('tour-de-han', 'Hangang Ilju'),
  ('silk-road-tour', 'Jibek Joly'),
  ('tour-des-hauts-de-laos', 'Vang Vieng – Luang Prabang'),
  ('route-des-cedres', 'Darb al-Arz'),
  ('ceylon-white-roads', 'Galle Fort White Roads'),
  ('maloti-classic', 'Maloti Classic'),
  ('baltijos-kalvu-klasika', 'Baltijos Kalvų Klasika'),
  ('baltijos-gristos-kalvos', 'Baltijos akmenų kelias'),
  ('classique-des-ardennes-luxembourgeoises', 'Éisleker Klassiker'),
  ('tour-des-paves-baltiques', 'Baltijas bruģa tūre'),
  ('vidzemes-bruga-klasika', 'Vidzemes Bruģa Klasika'),
  ('route-de-l-atlas', 'Dawrat al-Aṭlas'),
  ('cupa-codrilor', 'Cupa Codrilor'),
  ('madagascar-red-earth', 'Lalan-tany Mena'),
  ('steppe-d-oulan-bator', 'Ulaanbaataryn Tal'),
  ('muraille-de-malte', 'Is-Swar tal-Imdina'),
  ('routes-blanches-de-maurice', 'Routes Blanches de Maurice'),
  ('clasica-de-oaxaca', 'Clásica de Oaxaca'),
  ('langkawi-regional-challenge', 'Cabaran Gunung Raya'),
  ('classica-da-baia-de-maputo', 'Clássica da Baía de Maputo'),
  ('namib-sun-classic', 'Namib Sun Classic'),
  ('caledonia-lagoon-classic', 'Boucle du lagon calédonien'),
  ('abuja-plateau-classic', 'Aso Rock Classic'),
  ('paves-de-zelande', 'De Kasseien van Zeeland'),
  ('ronde-des-polders', 'Ronde van de Polders'),
  ('chrono-des-fjords', 'Fjordtempoen'),
  ('arctic-endurance-classic', 'Nordlysklassikeren'),
  ('kathmandu-stone-classic', 'Kathmandu – Bhaktapur'),
  ('himalayan-gateway-classic', 'Pokhara – Sarangkot'),
  ('classic-du-pacifique', 'Hawke’s Bay Pacific Classic'),
  ('otago-gravel-classic', 'Otago Gravel Classic'),
  ('chrono-du-cap', 'Cape Reinga Time Trial'),
  ('tasman-sea-classic', 'Tasman Sea Classic'),
  ('desert-to-sky-classic', 'Min ar-Rimāl ilā as-Samā'),
  ('clasica-del-istmo', 'Clásica del Istmo'),
  ('circuito-de-la-costa-verde', 'Circuito de la Costa Verde'),
  ('highlands-of-papua-challenge', 'Wahgi Highlands Challenge'),
  ('luzon-coastal-classic', 'Karera sa Baybayin ng Luzon'),
  ('islamabad-hills-trophy', 'Margalla Hills Trophy'),
  ('tour-de-mazovie', 'Mazowiecki Szlak Wisły'),
  ('circuit-des-lacs-de-mazurie', 'Szlakiem Jezior Mazurskich'),
  ('wielkopolska-classic', 'Wielkopolski Klasyk'),
  ('chrono-de-l-algarve', 'Contrarrelógio do Algarve'),
  ('volta-das-serras', 'Volta das Serras'),
  ('volta-do-atlantico', 'Volta do Atlântico'),
  ('vuelta-de-los-caminos-rojos', 'Vuelta de los Caminos Rojos'),
  ('grand-prix-des-carpathes', 'Marele Premiu al Carpaților'),
  ('kaldrma-de-sumadija', 'Šumadijska kaldrma'),
  ('ronde-de-sumadija', 'Krug kroz Šumadiju'),
  ('mur-de-kigali', 'Mur de Kigali'),
  ('tour-du-rift', 'Tour du Rift'),
  ('solomon-islands-coastal-race', 'Guadalcanal Coast Race'),
  ('gotland-gravel-classic', 'Gotlands grusvägar'),
  ('criterium-de-singapour', 'Marina Bay Criterium'),
  ('classique-des-hauts-cols', 'Klasika visokih prelazov'),
  ('velika-nagrada-de-la-soca', 'Velika nagrada Soče'),
  ('classique-des-paves-de-bratislava', 'Bratislavská dlažba'),
  ('trophee-des-tatras', 'Tatranská trofej'),
  ('circuit-du-lac-rose', 'Circuit du Lac Rose'),
  ('lobamba-highlands-classic', 'Lobamba Hills Challenge'),
  ('tour-du-togo', 'Tour du Togo'),
  ('tour-de-l-isan', 'Khon Kaen – Udon Thani'),
  ('route-des-cafes-du-timor', 'Rota do Café de Ermera'),
  ('circuit-des-salines', 'Dawrat Shaṭṭ al-Jarīd'),
  ('tonga-royal-circuit', 'Tongatapu Royal Circuit'),
  ('grand-prix-du-bosphore', 'Boğaziçi Büyük Ödülü'),
  ('boucle-de-zanzibar', 'Mzunguko wa Zanzibar'),
  ('classique-des-carpates-ukrainiennes', 'Ukrainska karpatska klasyka'),
  ('ronde-des-collines-de-kampala', 'Seven Hills of Kampala'),
  ('great-lakes-classic', 'Great Lakes Classic'),
  ('vuelta-de-la-banda-oriental', 'Vuelta de la Banda Oriental'),
  ('vuelta-de-los-caminos-blancos', 'Vuelta de los Caminos Blancos'),
  ('route-de-samarcande', 'Samarqand yo‘llari'),
  ('vuelta-de-los-tepuyes', 'Vuelta de los Tepuyes'),
  ('grand-prix-du-mekong', 'Cúp Đồng bằng sông Cửu Long'),
  ('vanuatu-volcano-classic', 'Tanna Volcano Challenge'),
  ('tour-d-upolu', 'Upolu Island Circuit'),
  ('cape-cobbles', 'Kaapse Keistene'),
  ('cape-wind-classic', 'Cape Wind Classic'),
  ('copperbelt-challenge', 'Copperbelt Ridge Challenge');

-- Per country, four classics followed by a stage race. Future countries are included.
insert into private.seasonal_race_names (slug,label)
select 'local-'||lower(country)||case when i = 5 then '-tour' else '-classic-'||i end,label
from (values
  ('AD', array['Critèrium de la Valira', 'Les Voltes d’Ordino', 'Premi de l’Avinguda Meritxell', 'Les Rampes de la Rabassa', 'Volta a les Set Parròquies']),
  ('AE', array['Sibāq Wāḥat al-‘Ayn', 'Darb Ḥattā', 'Ka’s Kurnīsh Abū Ẓaby', 'Taḥaddī Jabal Jays', 'Ṭawāf Ra’s al-Khayma']),
  ('AF', array['Dawr-e Dasht-e Balkh', 'Jām-e Bāghhā-ye Kandahār', 'Herāt – Injīl – Herāt', 'Sarballāyi-e Kotal-e Sālang', 'Se Ruz dar Darra-ye Panjshir']),
  ('AG', array['Flagship Cup of St John’s', 'Shirley Heights Pursuit', 'Falmouth Harbour Bell', 'The Fig Tree Drive', 'Antigua Bays Tour']),
  ('AL', array['Rrethi i Myzeqesë', 'Kupa e Kodrave të Beratit', 'Çmimi i Portit të Durrësit', 'Ngjitja e Llogarasë', 'Tri Ditë në Rivierë']),
  ('AM', array['Ararati dashti mrcavazk', 'Dilijani antarner', 'Gyumru gavat', 'Verelk Vardenyats lerrnantsk', 'Sevana lchi shurj']),
  ('AO', array['Marginal de Luanda', 'Troféu das Colinas do Huambo', 'Benguela – Lobito', 'Grande Prémio do Café do Uíge', 'Volta ao Planalto da Huíla']),
  ('AR', array['Doble San Pedro', 'Clásica de las Sierras Chicas', 'Rosario y las Barrancas del Paraná', 'Subida al Cristo Redentor', 'Tres Días de los Valles Calchaquíes']),
  ('AT', array['Rund ums Neusiedler Schilf', 'Mostviertler Birnenpreis', 'Welser Ringrennen', 'Kampf ums Kühtai', 'Drei Tage im Salzkammergut']),
  ('AU', array['Murray River Red Gums', 'King of the Adelaide Hills', 'Geelong Waterfront Sprint', 'The Otway Breakaway', 'Huon Valley Three Day']),
  ('AZ', array['Kür sahili yarışı', 'Şamaxı tepeleri', 'Bakı bulvarı kuboku', 'Qobustan yolları', 'Üç gün Şekide']),
  ('BA', array['Krug Posavine', 'Brda oko Travnika', 'Kup mostarskih mostova', 'Uspon na Trebević', 'Tri dana Hercegovine']),
  ('BB', array['Bridgetown Harbour Classic', 'Scotland District Rollers', 'Carlisle Bay Sprint', 'The Hackleton’s Cliff Road', 'Tour of the Sugar Parishes']),
  ('BD', array['Padma Nadīr Tīre', 'Chattogram Pāhāṛi Path', 'Dhaka Bijoy Sarani Cup', 'Sylhet Tea Gardens', 'Tin Din Chā Bāgāne']),
  ('BE', array['Prijs van de Rupelstreek', 'Les Balcons de la Semois', 'Omloop van de Zeesluis', 'Kasseien van de Zwalmstreek', 'Trois Jours des Pavés du Hainaut']),
  ('BF', array['Grand Prix de la plaine du Sourou', 'Les Buttes de Banfora', 'Flèche du boulevard de Bobo', 'La Route des potiers de Tiébélé', 'Tour du pays des cascades']),
  ('BG', array['Dunavska ravnina', 'Kupa na Rozovata dolina', 'Varna – Zlatni pyasatsi', 'Izkachvane na Shipka', 'Tri dni v Rodopite']),
  ('BH', array['Sibāq al-Muḥarraq', 'Jabal ad-Dukhān', 'Ka’s al-Manāma', 'Darb al-Lu’lu’', 'Ṭawāf al-Juzur']),
  ('BI', array['Grand Prix du lac Tanganyika', 'Les Balcons de Gitega', 'Prix du port de Bujumbura', 'La Montée de Bugarama', 'Trois Jours des collines du café']),
  ('BJ', array['Ruban des pêches de Ouidah', 'Circuit des collines de Dassa', 'Prix de l’Étoile rouge', 'Les Lacets de Natitingou', 'Boucles des palais d’Abomey']),
  ('BN', array['Muara Coastal Cup', 'Bukit Shahbandar', 'Pecutan Bandar Seri Begawan', 'Cabaran Tutong', 'Jelajah Lembah Belait']),
  ('BO', array['Premio del Salar de Uyuni', 'Vuelta a las Lomas de Tarija', 'Flecha de Santa Cruz', 'El Alto – La Cumbre', 'Tres Días en los Yungas']),
  ('BR', array['Circuito da Lagoa dos Patos', 'Troféu das Hortênsias de Gramado', 'Desafio da Orla do Recife', 'Clássica do Café de Minas', 'Giro do Vale do Paraíba']),
  ('BS', array['Nassau Harbour Bell', 'The Ridges of Eleuthera', 'Freeport Seafront Flyer', 'Cat Island Rake and Scrape', 'Three Days of Long Island']),
  ('BT', array['Phuentsholing Gateway Classic', 'The Punakha Terraces', 'Paro Airport Road Sprint', 'Crown of Dochula', 'Tour of the Black Mountains']),
  ('BW', array['Makgadikgadi Salt Pan Run', 'Trophy of the Tswapong Hills', 'Francistown Railway Cup', 'Kgale Hill Pursuit', 'Tour of the Eastern Hardveld']),
  ('BY', array['Paleskaya shasha', 'Kubak Navahrudka', 'Minski praspiekt', 'Minsk – Zaslaŭje', 'Try dni na Braslaŭskich aziorach']),
  ('BZ', array['The Northern Cane Road', 'Hummingbird Highway Pursuit', 'Belize City Seafront', 'Cayo Foothills Trophy', 'Three Days of the Macal']),
  ('CA', array['Red River Harvest Classic', 'Les Côtes de Charlevoix', 'Windsor Riverfront Dash', 'Race to Rogers Pass', 'Trois Jours du Saguenay']),
  ('CD', array['Grand Prix du Pool Malebo', 'Les Lacets de Bukavu', 'Ruban du fleuve à Kisangani', 'Défi des collines du Kongo Central', 'Boucles des lacs du Kivu']),
  ('CF', array['Prix des rives de l’Oubangui', 'Les Hauteurs de Boali', 'Bangui au sprint', 'Boucle des collines de la Kotto', 'Trois Jours du pays de la Lobaye']),
  ('CG', array['Grand Prix de la baie de Loango', 'Les Routes du Pool', 'Prix du bord de fleuve à Brazza', 'Le Mur de la Corniche', 'Tour des plateaux Batéké']),
  ('CH', array['Rund durchs Grosse Moos', 'Trofeo dei vigneti del Mendrisiotto', 'Prix des quais de Neuchâtel', 'Bergpreis am Klausenpass', 'Traversée des Alpes valaisannes']),
  ('CI', array['Prix de la lagune Ébrié', 'Les Bosses du pays baoulé', 'Sprint des quais de Grand-Bassam', 'Les Pentes du Tonkpi', 'Trois Jours de la boucle du cacao']),
  ('CL', array['Circuito del Valle Central', 'Los Cerros de Valparaíso', 'Premio Costanera de Viña', 'Curvas de Farellones', 'Vuelta a los Viñedos del Maule']),
  ('CM', array['Grand Prix des berges du Wouri', 'Boucle des chefferies de l’Ouest', 'Sprint du stade de Garoua', 'La Côte de Dschang', 'Trois Jours des Hauts Plateaux bamiléké']),
  ('CN', array['Huáběi Píngyuán Sài', 'Lóngjǐng Cháxiāng Bēi', 'Shànghǎi Wàitān Chōngcì Sài', 'Guìlín Shānshuǐ Sài', 'Huán Qiāndǎohú Zìxíngchē Sài']),
  ('CO', array['Circuito de la Sabana de Bogotá', 'Trofeo de las Fincas del Quindío', 'Cartagena de Indias al Malecón', 'Escalada al Alto de Letras', 'Vuelta a las Cumbres de Nariño']),
  ('CR', array['Premio de los Bananales de Limón', 'Los Repechos de Grecia', 'Meta del Paseo Colón', 'Reto al Irazú', 'Vuelta al Valle de los Santos']),
  ('CU', array['Premio de los Cañaverales de Matanzas', 'Las Lomas de Viñales', 'Flecha del Malecón Habanero', 'Subida a Topes de Collantes', 'Vuelta al Escambray']),
  ('CV', array['Circuito das Salinas do Sal', 'Troféu do Vale de São Domingos', 'Marginal do Mindelo', 'As Curvas da Serra Malagueta', 'Volta à Ilha de Santiago']),
  ('CY', array['Gýros tis Mesaorías', 'Kýpello Krasochorión', 'Drómos tou Mólou Lemesoú', 'Anávasi sto Tróodos', 'Treís Méres stin Páfo']),
  ('CZ', array['Polabská rovina', 'Kopce Českého ráje', 'Cena brněnského výstaviště', 'Výjezd na Ještěd', 'Tři dny na Vysočině']),
  ('DE', array['Preis der Elbmarschen', 'Bergisches Klingenrennen', 'Bremer Hafensprint', 'Über das Pflaster der Altmark', 'Drei Tage in der Lausitz']),
  ('DJ', array['Prix des salines d’Assal', 'Défi du col d’Arta', 'Critérium de la place Menelik', 'Les Virages du golfe de Tadjourah', 'Trois Jours du Goubet']),
  ('DK', array['Vadehavets Vindløb', 'Bakkeløbet ved Vejle Fjord', 'Aalborg Havnesprint', 'Brosten i Ribe', 'Tre Dage på Sydfyn']),
  ('DM', array['Roseau Bayfront Cup', 'The Morne Bruce Bend', 'Portsmouth Harbour Sprint', 'The Layou Valley Rise', 'Tour of the Nature Isle']),
  ('DO', array['Premio del Valle del Cibao', 'Los Altos de La Vega', 'Sprint del Malecón de Santo Domingo', 'Escalada a Constanza', 'Vuelta a la Cordillera Central']),
  ('DZ', array['Jā’izat Sahl Mitīja', 'Shurufāt al-Sāḥil al-Jazā’irī', 'Dawrat Wājihat Wahrān al-Baḥriyya', 'Ṣu‘ūd al-Sharī‘a', 'Ṭawāf Qurā al-Qabā’il']),
  ('EC', array['Circuito del Guayas', 'Las Lomas de Manabí', 'Malecón de Salinas', 'Reto al Paso de Papallacta', 'Vuelta a la Avenida de los Volcanes']),
  ('EE', array['Pärnu rannaring', 'Otepää kuplid', 'Tartu sillafiniš', 'Haanja mägede sõit', 'Kolm päeva Saaremaal']),
  ('EG', array['Sibāq Diltā an-Nīl', 'Hiḍāb al-Fayyūm', 'Ka’s Kurnīsh al-Iskandariyya', 'Ṭarīq al-Muqaṭṭam', 'Ṭawāf Wādī an-Nīl']),
  ('ER', array['Mitsiwa – Hirgigo', 'Keren – Hagaz', 'Asmara – Sembel', 'Filfil – Asmara', 'Tre Giorni dell’Altopiano Eritreo']),
  ('ES', array['Trofeo de las Marismas del Guadalquivir', 'Les Costes del Priorat', 'Premio de la Playa de San Lorenzo', 'Subida a la Bola del Mundo', 'Tres Días de los Puertos de León']),
  ('ET', array['Ziway – Meki – Ziway', 'YeHawassa Hayk Zuriya', 'YeBahir Dar Wancha', 'YeEntoto Daget', 'YeSimien Teraroch Zur']),
  ('FI', array['Pohjanmaan lakeusajo', 'Puijon mäkikisa', 'Turun jokirantasprintti', 'Harjujen kierros', 'Kolme päivää Saimaalla']),
  ('FJ', array['Nadi Cane Belt Classic', 'Coral Coast Rollers', 'Suva Kings Wharf Sprint', 'Savusavu Bay Challenge', 'Tour of the Sigatoka Valley']),
  ('FM', array['Colonia Harbour Classic', 'Sokehs Ridge Trophy', 'Kolonia Waterfront Rush', 'The Road to Nan Madol', 'Round Pohnpei in Three Days']),
  ('FR', array['Prix des salines de Guérande', 'Les Côtes des monts du Lyonnais', 'Prix des quais de Bordeaux', 'À l’assaut du col du Granon', 'Trois Jours des vallées béarnaises']),
  ('GA', array['Prix des rives de l’Ogooué', 'Les Bosses du Haut-Ogooué', 'Boulevard de l’Indépendance à Libreville', 'La Côte de la Lopé', 'Les Trois Jours des monts de Cristal']),
  ('GB', array['Fens and Windmills', 'Cymoedd y De', 'The Blackpool Bell', 'Wolds and Dales Trophy', 'Three Days of the Scottish Borders']),
  ('GD', array['Carenage Wharf Trophy', 'Nutmeg Hill Chase', 'Grand Anse Seafront Rush', 'The Grand Etang Bend', 'Spice Coast Three Day']),
  ('GE', array['Alaznis veli', 'Kakhetis venakhebi', 'Batumis bulvari', 'Gomboris ugheltekhili', 'Sami dghe Svanetshi']),
  ('GH', array['Keta Lagoon Classic', 'Akwapim Ridge Race', 'Tema Harbour Dash', 'The Aburi Climb', 'Three Days of Ashanti']),
  ('GM', array['Banjul Atlantic Drive', 'The Upper River Trophy', 'The Serrekunda Bell', 'Mango Roads of Brikama', 'Tour of the Two Banks']),
  ('GN', array['Grand Prix des rizières de Boffa', 'Les lacets de Kindia', 'Critérium de Kaloum', 'La Côte du mont Gangan', 'Tour des sources du Fouta-Djalon']),
  ('GQ', array['Circuito del Paseo Marítimo de Bata', 'Las Colinas de Evinayong', 'Premio del Puerto de Malabo', 'Reto al Pico Basilé', 'Vuelta a la Isla de Bioko']),
  ('GR', array['Kámpos tis Thessalías', 'Kýpello ton Elaiónon tis Messinías', 'Gýros tis Paralías Thessaloníkis', 'Anávasi sto Pílio', 'Tríimero tis Píndou']),
  ('GT', array['Carrera del Valle del Motagua', 'Los Altos de Antigua', 'Premio de la Avenida Reforma', 'Subida al Mirador de Atitlán', 'Vuelta al País del Quetzal']),
  ('GW', array['Circuito do Porto de Bissau', 'Troféu das Colinas do Boé', 'Bafatá às Margens do Geba', 'Grande Prémio do Caju de Gabú', 'Volta às Terras do Corubal']),
  ('GY', array['The Essequibo Coast Run', 'Linden Red Hills Trophy', 'Georgetown Seawall Sprint', 'The Soesdyke Highway Bell', 'Tour of the Demerara Banks']),
  ('HN', array['Circuito del Valle de Sula', 'Las Lomas de Copán', 'Flecha de La Ceiba', 'Subida a La Tigra', 'Tres Días por las Tierras del Café']),
  ('HR', array['Slavonska ravnica', 'Kup zagorskih brega', 'Splitska riva', 'Uspon na Ćićariju', 'Tri dana istarskih kaštela']),
  ('HT', array['Prix de la plaine du Cul-de-Sac', 'Les Hauteurs de Jacmel', 'Sprint du boulevard du Cap-Haïtien', 'Montée de Kenscoff', 'Tour de la Côte des Arcadins']),
  ('HU', array['Alföldi Szélverseny', 'Balatoni Dombok Kupája', 'Szegedi Tisza-parti Hajrá', 'Kékestető Hegyi Díj', 'Három nap a Bakonyban']),
  ('ID', array['Balap Sawah Karawang', 'Piala Bukit Menoreh', 'Sprint Ancol', 'Tanjakan Kelok Sembilan', 'Jelajah Danau Toba']),
  ('IE', array['Rás na Móna', 'The Slopes of Slieve Bloom', 'Galway Promenade Trophy', 'The Corkscrew of the Burren', 'Three Days of West Cork']),
  ('IL', array['Merotz Emek Yizre’el', 'Giv’ot HaGalil', 'Gvia Tayelet Tel Aviv', 'Aliyat Beit Oren', 'Sovev HaKinneret']),
  ('IN', array['Cauvery Delta Wheelrace', 'The Nilgiri Tea Roads', 'Marine Drive Mumbai Sprint', 'Queen of the Ghats', 'Tour of the Aravalli Hills']),
  ('IQ', array['Sibāq Sahl Ninawā', 'Tilāl Kirkūk', 'Ka’s Shāri‘ al-Rashīd', 'Arbīl – Shaqlāwa', 'Ṭawāf Wādī Dijla']),
  ('IR', array['Dawr-e Dasht-e Gorgān', 'Jām-e Chāy-e Lāhijān', 'Sāhel-e Bandar-e Anzalī', 'Sarbālāyi-e Dizin', 'Se Ruz dar Alborz']),
  ('IS', array['Flóahringurinn', 'Mosfellsbikarinn', 'Sprettur við Tjörnina', 'Brekka upp á Hellisheiði', 'Þrír dagar á Snæfellsnesi']),
  ('IT', array['Gran Premio delle Risaie di Vercelli', 'Muri delle Langhe', 'Freccia del Lido di Camaiore', 'Scalata al Passo Gavia', 'Tre Giorni delle Valli Bergamasche']),
  ('JM', array['The Cane Fields of Clarendon', 'Blue Mountain Foothills', 'Kingston Harbour Sprint', 'The Fern Gully Climb', 'Tour of the Cockpit Country']),
  ('JO', array['Sibāq al-Aghwār', 'Tilāl ‘Ajlūn', 'Ka’s al-‘Aqaba', 'Taḥaddī Jabal Nībū', 'Ṭawāf Darb al-Mulūk']),
  ('JP', array['Kantō Heiya Rōdo Rēsu', 'Biei no Oka Meguri', 'Yokohama Minato Supurinto', 'Norikura Tōge no Kessen', 'Tsūru do Shinshū']),
  ('KE', array['Kano Plains Classic', 'The Slopes of Kiambu', 'Mombasa Tusks Sprint', 'Kerio Valley Ascent', 'Tour of the Nandi Hills']),
  ('KG', array['Chüy Öröönünün Kubogu', 'Arslanbap Jaryshy', 'Bishkek – Tokmok', 'Töö-Ashuu Ashuusu', 'Ysyk-Köl Veloturu']),
  ('KH', array['Phnom Penh – Kandal', 'Kampot – Bokor', 'Siem Reap – Angkor Thom', 'Battambang – Phnom Sampeau', 'Sam Thngai Tam Tonle Sap']),
  ('KI', array['Betio Causeway Trophy', 'Eita Ocean Road', 'Bairiki Bell Lap', 'Bonriki Crosswinds', 'Tour of South Tarawa']),
  ('KM', array['Grand Prix du port de Moroni', 'Les Virages du Karthala', 'Prix des quais de Mutsamudu', 'La Route de l’ylang-ylang', 'Trois Jours de Ngazidja']),
  ('KN', array['Basseterre Bay Sprint', 'The Brimstone Hill Bell', 'Charlestown Waterfront', 'The Saddle Hill Loop', 'Tour of the St Kitts Sugar Estates']),
  ('KP', array['P’yŏngyang – Namp’o', 'Kaesŏng Songaksan', 'Wŏnsan Haean Kil', 'Paektusan Ollagagi', 'Taedonggang Ilju']),
  ('KR', array['Gimje Pyeongya Daehoe', 'Boseong Nokchabat Gil', 'Busan Gwangalli Sprint', 'Jeju Oreum Jajeongeo Daehoe', 'Namhae Ilju']),
  ('KW', array['Sibāq al-Jahrā’', 'Ṭarīq al-Muṭlā‘', 'Ka’s Sūq Sharq', 'Darb al-Wafra', 'Ṭawāf al-Khalīj']),
  ('KZ', array['Saryarqa Zholy', 'Kökshetau Belesteri', 'Astana Esil Kubogy', 'Almaty – Medeu', 'Zhetisu Tury']),
  ('LA', array['Savannakhet – Seno', 'Vientiane – Phou Khao Khouay', 'Vientiane Rim Khong', 'Luang Prabang – Pak Ou', 'Sam Van Thung Hai Hin']),
  ('LB', array['Sibāq Sahl al-Biqā‘', 'Karm al-Batrūn', 'Ka’s Kurnīsh Bayrūt', 'Ṭal‘at al-Arz', 'Ṭawāf Jabal Lubnān']),
  ('LC', array['Vieux Fort Windward Cup', 'The Morne Fortune Crown', 'Castries Harbour Dash', 'Soufrière Pitons Challenge', 'Tour of the Banana Coast']),
  ('LI', array['Rheindammrennen', 'Eschenberger Schleife', 'Vaduzer Städtle-Sprint', 'Bergpreis Malbun', 'Drei Tage im Fürstentum']),
  ('LK', array['Jaffna Palmyra Roads', 'The Kandy Lake Trophy', 'Galle Face Sprint', 'King of Kadugannawa', 'Tour of the Tea Country']),
  ('LR', array['Cape Mesurado Coast Trophy', 'Bomi Hills Chase', 'The Buchanan Break', 'Ganta to Sanniquellie', 'Three Days of Bong County']),
  ('LS', array['Maseru Lowlands Wheelrace', 'The Red Cliffs of Leribe', 'Mohokare River Sprint', 'The Roof of Moteng Pass', 'Tour of the Maloti Sky Roads']),
  ('LT', array['Nemuno deltos lenktynės', 'Žemaitijos kalvų taurė', 'Klaipėdos uosto finišas', 'Aukštaitijos ežerų kelias', 'Trys dienos Dzūkijoje']),
  ('LU', array['Prix des écluses de Remich', 'Duerch d’Mëllerdall', 'La Flèche de l’Alzette', 'Les lacets de Vianden', 'Dräi Deeg am Éislek']),
  ('LV', array['Zemgales līdzenuma brauciens', 'Siguldas kalnu kauss', 'Liepājas ostas sprints', 'Gaujas loku sacīkstes', 'Trīs dienas Vidzemē']),
  ('LY', array['Sibāq Sahl al-Jifāra', 'Darb Gharyān', 'Ka’s Mīnā’ Ṭarābulus', 'Ṭarīq Shāḥāt', 'Ṭawāf al-Jabal al-Akhḍar']),
  ('MA', array['Sibāq Sahl al-Gharb', 'Ṭarīq al-Argān', 'Jā’izat Kūrnīsh Agādīr', 'Ṣu‘ūd Tīzī n Tīshkā', 'Ṭawāf al-Aṭlas al-Kabīr']),
  ('MC', array['Prix du port Hercule', 'Les Lacets de Sainte-Dévote', 'Critérium du Larvotto', 'Montée de la Condamine', 'Trois Jours du Rocher']),
  ('MD', array['Circuitul Luncii Prutului', 'Cupa Dealurilor din Codri', 'Premiul Porților Chișinăului', 'Drumul Vinului de la Cricova', 'Trei Zile pe Nistru']),
  ('ME', array['Krug Zetske ravnice', 'Bokeljske krivine', 'Kup barske luke', 'Uspon na Lovćen', 'Tri dana oko Skadarskog jezera']),
  ('MG', array['Prix de la plaine du Betsimitatatra', 'Les Douze Collines d’Imerina', 'Prix des quais de Toamasina', 'La Montée d’Ankaratra', 'Boucles des Hautes Terres']),
  ('MH', array['Majuro Lagoon Road Race', 'Laura Trade Winds', 'Uliga Dock Sprint', 'The Delap Crosswinds', 'Three Days of Majuro']),
  ('MK', array['Krug niz Pelagonija', 'Tikveški lozja', 'Ohridski kej', 'Iskačuvanje na Vodno', 'Tri dena pokraj Vardar']),
  ('ML', array['Prix de la plaine du Niger', 'Les Hauteurs de Kati', 'Critérium de Ségou', 'Défi des monts Mandingues', 'Tour du pays des manguiers de Sikasso']),
  ('MM', array['Yangon – Thanlyin', 'Mandalay – Pyin Oo Lwin', 'Nay Pyi Taw – Pyinmana', 'Bagan – Popa Taung', 'Inle Kan Pat']),
  ('MN', array['Tuulyn Khöndii', 'Bogd Khany Bel', 'Ulaanbaatar Tsom', 'Erdenet – Bulgan', 'Orkhony Khöndiig Toirokh Ayalal']),
  ('MR', array['Prix du banc d’Arguin', 'Les Contreforts de l’Adrar', 'Flèche du port de Nouadhibou', 'Le Défi de la passe de Djouk', 'Trois Jours du Tagant']),
  ('MT', array['Ta’ Qali Airfield Trophy', 'Dawra tal-Imdina', 'Valletta Waterfront Dash', 'It-Telgħa tas-Saqqajja', 'Tlett Ijiem f’Għawdex']),
  ('MU', array['Circuit des cannes de Flacq', 'Les virages de Chamarel', 'Prix du front de mer de Mahébourg', 'La Route du thé de Bois Chéri', 'Trois Jours de la Rivière Noire']),
  ('MV', array['Malé Ring Road Cup', 'Sinamalé Bridge Chase', 'Hulhumalé Beach Sprint', 'Addu Causeway Classic', 'Tour of the Equatorial Atoll']),
  ('MW', array['Salima Lakeshore Cup', 'Zomba Foothills Race', 'Lilongwe Capital Sprint', 'The Thyolo Tea Roads', 'Tour of the Shire Highlands']),
  ('MX', array['Circuito de los Cenotes de Yucatán', 'Clásica de los Altos de Jalisco', 'Premio del Malecón de Veracruz', 'Reto al Nevado de Toluca', 'Vuelta a la Sierra Gorda']),
  ('MY', array['Piala Sawah Kedah', 'Bukit Pulau Pinang', 'Pecutan Dataran Merdeka', 'Cabaran Genting Sempah', 'Jelajah Lembah Kinta']),
  ('MZ', array['Circuito da Baía de Maputo', 'Troféu dos Montes de Gurué', 'Prémio da Marginal da Beira', 'As Curvas de Manica', 'Volta ao Vale do Zambeze']),
  ('NA', array['Walvis Bay Salt Road', 'Khomas Hochland Chase', 'Swakopmund Pier Sprint', 'The Bends of Büllsport', 'Three Days of Damaraland']),
  ('NE', array['Grand Prix de la vallée du Niger', 'Les Pentes du Damagaram', 'Sprint du pont Kennedy', 'Les Dunes de l’Ader', 'Tour de la région des girafes de Kouré']),
  ('NG', array['Lagos Lagoon Flyer', 'The Olumo Rock Trophy', 'Kaduna Independence Way Sprint', 'Hills of Ibadan', 'Tour of the Jos Plateau']),
  ('NI', array['Premio del Llano de León', 'Lomas de Matagalpa', 'Flecha del Lago de Granada', 'Subida al Mirador de Catarina', 'Tres Días por las Segovias']),
  ('NL', array['Omloop van de Haarlemmermeer', 'De Zevenheuvelenprijs', 'Havenkoers van Vlissingen', 'De Kasseien van Drenthe', 'Driedaagse van de Brabantse Kempen']),
  ('NO', array['Jærens vindritt', 'Bakkene ved Mjøsa', 'Bodø havnespurt', 'Klatringen til Dalsnibba', 'Tre dager i Hardanger']),
  ('NP', array['Tarāī Saḍak Dauḍ', 'Palpāko Dā̃ḍā', 'Birāṭnagar – Itaharī', 'Pokharā – Sarāṅkoṭ', 'Kāṭhmāḍaũ Upatyakā Parikramā']),
  ('NR', array['Yaren Island Ring', 'The Buada Rise', 'Anibare Bay Sprint', 'The Command Ridge Cup', 'Tour of the Fourteen Districts']),
  ('NZ', array['Canterbury Plains Pursuit', 'Waikato Dairy Hills', 'Napier Marine Parade Sprint', 'The Banks Peninsula Bays', 'Three Days of Central Otago']),
  ('OM', array['Sibāq Sahl al-Bāṭina', 'Wādī Banī Khālid', 'Ka’s Maṭraḥ', 'Ṣu‘ūd Jabal Shams', 'Ṭawāf Bilād al-Lubān']),
  ('PA', array['Circuito de los Llanos de Coclé', 'Los Altos de Capira', 'Premio de la Cinta Costera', 'Reto al Volcán Barú', 'Vuelta a las Tierras Altas de Chiriquí']),
  ('PE', array['Premio del Valle de Ica', 'Clásica de las Lomas de Lachay', 'Flecha del Callao', 'Escalada al Abra Málaga', 'Vuelta al Callejón de Huaylas']),
  ('PG', array['Markham Valley Wheelrace', 'Port Moresby Hill Chase', 'Lae Harbour Classic', 'The Goroka Switchbacks', 'Tour of the Highlands Highway']),
  ('PH', array['Karera sa Kapatagan ng Luzon', 'The Chocolate Hills Cup', 'Roxas Boulevard Sprint', 'Akyat sa Baguio', 'Tatlong Araw sa Batangas']),
  ('PK', array['Indus Plains Road Race', 'Potohar Ridge Trophy', 'Karachi Sea View Sprint', 'Battle of Babusar Top', 'Tour of the Hunza Valley']),
  ('PL', array['Wyścig Żuławski', 'Korona Wzgórz Trzebnickich', 'Finisz nad Bałtykiem w Gdyni', 'Pętla Kaszubska', 'Trzy Dni na Roztoczu']),
  ('PS', array['Sibāq Sahl Arīḥā', 'Tilāl Rām Allāh', 'Ka’s Ghazza al-Baḥriyya', 'Darb Zaytūn Nābulus', 'Ṭawāf Jibāl al-Khalīl']),
  ('PT', array['Prémio das Lezírias do Tejo', 'Rota das Aldeias de Xisto', 'Circuito da Marginal de Matosinhos', 'Subida à Torre', 'Volta às Serras da Beira']),
  ('PW', array['Airai Coral Road', 'The Babeldaob Rollers', 'Koror Bridge Sprint', 'Ngardmau Rainforest Trophy', 'Tour of the Compact Road']),
  ('PY', array['Premio del Chaco Bajo', 'Las Colinas de Paraguarí', 'Flecha de la Costanera de Asunción', 'Trepa al Cerro de Areguá', 'Vuelta al Lago Ypacaraí']),
  ('QA', array['Sibāq al-Shamāl', 'Darb Zikrīt', 'Ka’s Kurnīsh al-Dawḥa', 'Ṭarīq az-Zubāra', 'Ṭawāf Sāḥil al-Khawr']),
  ('RO', array['Circuitul Câmpiei Bărăganului', 'Cupa Colinelor Buzăului', 'Săgeata de pe Faleza Dunării', 'Drumul Cetăților Săsești', 'Trei Zile în Podgoriile Moldovei']),
  ('RS', array['Krug po Banatu', 'Kup Šumadijskih brda', 'Novosadski kej', 'Uspon na Avalu', 'Tri dana na Fruškoj gori']),
  ('RU', array['Gonka po Donskoy stepi', 'Kubok Valdayskikh kholmov', 'Sprint na Nevskom', 'Pod’yom na Mashuk', 'Tri dnya na Volge']),
  ('RW', array['Grand Prix des rives de l’Akagera', 'Les lacets de Kigali', 'Sprint de la Corniche de Rubavu', 'La Route du thé de Gisovu', 'Tour des collines du lac Kivu']),
  ('SA', array['Sibāq Wāḥat al-Aḥsā’', 'Tilāl al-Bāḥa', 'Ka’s Kurnīsh Jidda', 'Ṣu‘ūd al-Hadā', 'Ṭawāf ‘Asīr']),
  ('SB', array['Honiara Seafront Criterium', 'The Guadalcanal Foothills', 'Lungga Bridge Dash', 'Auki Coast Road Trophy', 'Guadalcanal Coast Three Day']),
  ('SC', array['Prix du front de mer de Victoria', 'Les Lacets de Sans Souci', 'Praslin Baie Sainte-Anne Sprint', 'La Côte de la Misère', 'Trois Jours de Mahé']),
  ('SD', array['Sibāq Sahl al-Jazīra', 'Tilāl Kassalā', 'Ka’s al-Kharṭūm', 'Ṭarīq Jabal Awliyā’', 'Ṭawāf al-Nīlayn']),
  ('SE', array['Östgötaslättens linjelopp', 'Backarna på Österlen', 'Malmö hamnspurt', 'Kustvägen genom Bohuslän', 'Tre dagar i Dalarna']),
  ('SG', array['Changi Coast Road Trophy', 'King of Mount Faber', 'Marina Bay Bell', 'Bukit Timah Chase', 'Three Days of the Garden City']),
  ('SI', array['Prekmurska ravnina', 'Pokal Goriških brd', 'Ciljni sprint v Kopru', 'Vzpon na Vršič', 'Trije dnevi na Krasu']),
  ('SK', array['Preteky Podunajskou nížinou', 'Pohár Malých Karpát', 'Košická cieľová rovinka', 'Stúpanie na Štrbské Pleso', 'Tri dni na Liptove']),
  ('SL', array['Freetown Lumley Beach Cup', 'The Kabala Ridges', 'Bo City Sprint', 'Hill Station Crown', 'Tour of the Freetown Peninsula']),
  ('SM', array['Circuito del Torrente Ausa', 'Coppa dei Castelli', 'Trofeo di Serravalle', 'Scalata al Titano', 'Tre Giorni delle Torri']),
  ('SN', array['Grand Prix des rizières de Podor', 'Les Collines de Popenguine', 'Sprint de la Langue de Barbarie', 'Les Virages des Mamelles de Dakar', 'Trois Jours du Sine-Saloum']),
  ('SO', array['Tartanka Webiga Shabeelle', 'Buuraha Togdheer', 'Koobka Xeebta Liido', 'Berbera – Sheekh', 'Saddex Maalmood ee Jubba']),
  ('SR', array['Ronde van de rijstvelden van Nickerie', 'Trofee van de Brownsberg', 'Sprint aan de Waterkant', 'Paraklassieker', 'Driedaagse langs de Surinamerivier']),
  ('SS', array['The White Nile Wheels', 'Jebel Kujur Challenge', 'Juba Bridge Sprint', 'The Torit Foothills', 'Tour of Equatoria']),
  ('ST', array['Circuito da Baía de Ana Chaves', 'Prémio das Roças de Cacau', 'Corrida da Marginal de São Tomé', 'Subida a Monte Café', 'Volta à Ilha do Príncipe']),
  ('SV', array['Premio del Valle de Zapotitán', 'Las Colinas de Apaneca', 'Flecha de La Libertad', 'Escalada al Boquerón', 'Vuelta a la Ruta de las Flores']),
  ('SY', array['Sibāq Sahl al-Ghāb', 'Tilāl Ḥimṣ', 'Ka’s Mīnā’ al-Lādhiqiyya', 'Ṭal‘at Qāsyūn', 'Ṭawāf Wādī al-Naṣārā']),
  ('SZ', array['Sugarcane Roads of Simunye', 'Malkerns Valley Cup', 'Manzini Market Sprint', 'King of Malolotja', 'Tour of the Highveld Passes']),
  ('TD', array['Circuit des rives du Chari', 'Les Buttes du Guéra', 'Flèche du centre de N’Djamena', 'La Route des greniers de Mongo', 'Trois Jours du Ouaddaï']),
  ('TG', array['Prix du cordon lagunaire', 'La Boucle de Kpalimé', 'Aného – Lomé', 'Les Balcons de Danyi', 'Tour des terres de café du Kloto']),
  ('TH', array['Thung Na Ayutthaya', 'Noen Khao Yai', 'Thanon Ratchadamnoen Cup', 'Ching Yot Doi Inthanon', 'Sam Wan Thi Lanna']),
  ('TJ', array['Vodii Vakhsh', 'Jomi Hisor', 'Khujand – Būston', 'Aghbai Anzob', 'Se Rūz dar Pomir']),
  ('TL', array['Circuito de Lospalos', 'Taça das Colinas de Baucau', 'Prémio da Baía de Díli', 'Subida a Dare', 'Volta às Terras do Café de Ermera']),
  ('TM', array['Garagum ýoly', 'Köpetdagyň etekleri', 'Aşgabat kubogy', 'Balkanabat – Serdar', 'Üç gün Hazar kenarynda']),
  ('TN', array['Sibāq Mallāḥāt Ṣafāqis', 'Tilāl al-Waṭan al-Qiblī', 'Jā’izat Kūrnīsh Banzart', 'Ṣu‘ūd Jabal Zaghwān', 'Ṭawāf Basātīn al-Sāḥil']),
  ('TO', array['Tongatapu Coast Cup', 'Vava’u Ridge Race', 'Nuku’alofa Waterfront Sprint', 'The Hihifo Crosswinds', 'Tour of the Blowholes']),
  ('TR', array['Çukurova Yol Yarışı', 'Kapadokya Yokuşları', 'İzmir Kordon Sprinti', 'Uludağ Tırmanışı', 'Üç Gün Ege Kıyılarında']),
  ('TT', array['Caroni Plains Classic', 'The Lady Young Lookout', 'Queen’s Park Savannah Sprint', 'Arima Ridge Trophy', 'Three Days of Tobago']),
  ('TV', array['Funafuti Lagoon Road', 'The Fongafale Trade Winds', 'Vaiaku Waterfront Dash', 'Trophy of the Narrow Road', 'Three Days on the Atoll']),
  ('TZ', array['Mbio za Bonde la Rufiji', 'Kombe la Vilima vya Mbeya', 'Kasi ya Pwani ya Tanga', 'Mlima wa Kitonga', 'Siku Tatu za Milima ya Usambara']),
  ('UA', array['Perehony Tavriiskym Stepom', 'Kubok Podilskykh Pahorbiv', 'Odeskyi Prymorskyi Sprint', 'Pidiiom na Uzhotskyi Pereval', 'Try Dni v Karpatakh']),
  ('UG', array['The Jinja Nile Crossing', 'Kampala Ridgeways Trophy', 'Entebbe Lakeside Sprint', 'The Kigezi Climbs', 'Tour of the Crater Lakes']),
  ('US', array['Kansas Wheatbelt Road Race', 'The Hocking Hills Horseshoe', 'Atlantic City Boardwalk Sprint', 'Independence Pass Ascent', 'Three Days of the Blue Ridge']),
  ('UY', array['Premio de los Arrozales del Este', 'Rutas de las Cuchillas', 'Flecha de la Rambla de Montevideo', 'Clásica del Cerro San Antonio', 'Tres Días por las Sierras de Minas']),
  ('UZ', array['Farg‘ona vodiysi poygasi', 'Samarqand adirlari', 'Buxoro kubogi', 'Chimyon dovoni', 'Uch kun Zarafshon bo‘yida']),
  ('VA', array['Premio del Colonnato', 'La Salita del Belvedere', 'Trofeo di Piazza San Pietro', 'Circuito dei Giardini Vaticani', 'Tre Giorni delle Mura Leonine']),
  ('VC', array['Kingstown Waterfront Trophy', 'The Mesopotamia Valley Cup', 'Arnos Vale Sprint', 'Windward Hill Chase', 'Tour of the Leeward Road']),
  ('VE', array['Premio de los Llanos de Apure', 'Clásica de las Colinas de Aragua', 'Sprint del Paseo del Lago', 'Ascenso al Pico El Águila', 'Tres Días del Páramo Andino']),
  ('VN', array['Đường đua Đồng Tháp Mười', 'Cúp Đồi chè Thái Nguyên', 'Nước rút bên sông Hàn', 'Chinh phục đèo Ô Quy Hồ', 'Ba ngày trên cao nguyên đá Đồng Văn']),
  ('VU', array['Port Vila Seafront Trophy', 'Mele Bay Rise', 'Luganville Wharf Sprint', 'The Devil’s Point Chase', 'Tour of Efate Ring Road']),
  ('WS', array['Apia Harbour Bell', 'The Roads of Le Mafa', 'Faleolo Seafront Sprint', 'The Cross Island Climb', 'Tour of the Upolu Coast']),
  ('YE', array['Sibāq Sahl Tihāma', 'Ka’s Tilāl Ibb', 'Kurnīsh al-Mukallā', 'Ṭarīq al-Bunn fī Ḥarāz', 'Ṭawāf Wādī Ḥaḍramawt']),
  ('ZA', array['West Coast Salt Pans Classic', 'Midlands Meander Trophy', 'Durban Golden Mile Sprint', 'Die Helshoogte-klim', 'Drie Dae in die Boland']),
  ('ZM', array['Kafue Flats Classic', 'The Hills of Chipata', 'Lusaka Cairo Road Sprint', 'The Chirundu Escarpment', 'Tour of the Copperbelt']),
  ('ZW', array['The Lowveld Cane Fields', 'Eastern Highlands Pursuit', 'Bulawayo City Bell', 'The Vumba Climb', 'Three Days of the Matobo Hills'])
) as catalog(country,labels)
cross join lateral unnest(labels) with ordinality as x(label,i);

-- Each letter is a relative sector, not a fixed kilometre count.
-- F/f flat, u/v false flat and return, h/d hill and descent, r short ramp,
-- M/m/D sustained climb, steeper pitch and descent, P/b flat and uphill pavé.
-- Rotate the shape as well as the distance. Use a separate deterministic
-- variation for each sector. Round cumulative endpoints, never individual
-- lengths, so the final endpoint is exactly the advertised distance.
create or replace function private.seasonal_stage_sectors(
  p_family text, p_km numeric, p_seed int, p_year int
)
returns table (
  segment_number smallint, distance_km numeric, terrain_type text,
  surface_type text, average_gradient_pct numeric
)
language plpgsql immutable strict set search_path = ''
as $sectors$
declare
  v_options text[] := case p_family
    when 'prologue' then array['F','Ff']
    when 'tt_flat' then array['FFfF','FfFFf','fFFF']
    when 'tt_rolling' then array['FuvFF','FFhdF','fuvFFf','FFFuvf']
    when 'tt_cobbles' then array['FPFPfPf','fPFFPFP','FFPfPPf']
    when 'flat' then array['FFFuvFFFFFfFF','FFFFfFFFFFuvF','FFFFfFFFFFFF','FFuvFFFFfuvFFF','FFuvFFfFFFuvFF','FuvFFfFFFFFFFF']
    when 'sprint' then array['FFFFuvFFFfFFFF','FuvFFfFFFFFFFF','FFFFFfFFFFFF','FFuvFFuvFFfFFFF','FFFfFFFFuvFFFF','FFuvFFFFFuvFFFF']
    when 'rolling_sprint' then array['FFFhdFFFfFFFF','FhdFFFFFuvFFF','FFFfFFhdFFFF','FFuvFFhdFfFFFF']
    when 'hilly' then array[
      'FFhdFhdFFrdFhdf','FuvFhdFhdFhdFfr','FhdFhdFfhdFrdFh','FFhdfhdFFhdfrdf',
      'FhdfhdFhdfhdFrdf','FrdFhdFFhdFhdFf','FFhdFhdFFhdfhdfh','FhdFFhdFfrdfhdF']
    when 'summit' then array['FFFFFFFFMMMmm','FFFFFfFFMMmm','FFFFFFfFFMMmmm','FFFFfFFFMMMmr']
    when 'mountain' then array[
      'FFhdfMmDFfMmDFMm','FMmDFhdfFMMmDf','FhdFfMMDFhdFMmm','FFMmDfMmDFfMMm',
      'FMMDFfhdFMmMDFh','FhdFMMDfMMmDFMm','FFMmfDFMMDFhdfMm','FMmDFFhdFfMmMmf']
    when 'hilly_cobbles' then array[
      'FFPhdFbdFPhdfPrdPf','FhdFPbdFhdFPhdfPb','FPbdFhdFPhdFbdPfP','FFhdfPhdPbdFPhdPf',
      'FPhdFPbdFhdFPfrdP','FbdFPFhdPhdfPbdPfh']
    when 'selective_cobbles' then array[
      'FFPPbdPFPFPbdPPf','FPFPPhdFPPbdPfPP','FFPbdPPFPPFPbdPfP','FPbdFPPFPPhdPPfPb']
    when 'sprint_cobbles' then array['FPFPPFFPFPFF','FFPPFPFPFPfFF','FPFFPPFPPfFF']
    else null end;
  v_shape text;
begin
  if v_options is null then raise exception 'Unknown route preset.' using detail = p_family; end if;
  v_shape := v_options[1 + mod(p_seed + p_year - 7, cardinality(v_options))];
  return query
  with parts as (
    select n::smallint as pos, code, base_weight, grade,
      ('x'||substr(md5(p_seed||':'||p_year||':'||n),1,7))::bit(28)::int as noise
    from unnest(string_to_array(v_shape, null)) with ordinality as x(code,n)
    join (values
      ('F',11,0), ('f',5,0), ('u',4,2.2), ('v',4,-2.2), ('h',6,5.1),
      ('d',5,-5.3), ('r',3,8.0), ('M',12,5.9), ('m',7,7.8), ('D',18,-6.3),
      ('P',case when p_family = 'hilly_cobbles' then 6 else 8 end,0), ('b',4,5.9)
    ) as detail(code,base_weight,grade) using (code)
  ), weights as (
    select pos,code,base_weight * (90 + mod(noise,21)) as weight,
      case when grade = 0 then 0 else grade + (mod(noise/23,17)-8) / 10.0 end as slope
    from parts
  ), ends as (
    select pos,code,slope,round(p_km * sum(weight) over(order by pos) / sum(weight) over(),2) as km
    from weights
  )
  select pos, km - lag(km,1,0::numeric) over(order by pos),
    case when slope > 0 then 'climb' when slope < 0 then 'descent' else 'flat' end,
    case when code in ('P','b') then 'cobbles' else 'asphalt' end, slope
  from ends order by pos;
end;
$sectors$;
revoke all on function private.seasonal_stage_sectors(text,numeric,int,int) from public, anon, authenticated, service_role;

create or replace function private.apply_seasonal_race_designs(
  p_season_id uuid, p_country_id uuid default null, p_templates_only boolean default false
)
returns integer
language plpgsql security definer set search_path = ''
as $apply$
declare
  v_year int;
  v_candidates uuid[];
  v_ids uuid[];
begin
  select game_year into v_year from public.seasons
  where id = p_season_id and game_year >= 7
    and (status = 'planned' or (p_country_id is not null and status = 'active'))
  for share;
  if not found then return 0; end if;

  -- Lock before checking commitments. An existing edition, even on a retry
  -- of provisioning, must not acquire a different route after registration.
  v_candidates := array(
    select e.id from public.race_editions e
    join public.races r on r.id = e.race_id
    join public.race_categories c on c.id = e.race_category_id
    where e.season_id = p_season_id and r.competition_type = 'standard'
      and not r.is_grand_tour and e.status in ('planned','registration_open')
      and (p_country_id is null or (c.code = 'local' and r.country_id = p_country_id))
      and (not p_templates_only or not exists (
        select from public.stages t where t.race_edition_id = e.id and not exists (
          select from private.seasonal_stage_baselines b
          where b.race_id = e.race_id and b.stage_number = t.stage_number
        )
      ))
      and r.slug not like 'federation-%'
      and not exists (select from public.national_federation_race_projects f where f.race_id = r.id)
      and not exists (select from private.seasonal_race_editions x where x.race_edition_id = e.id)
      and exists (select from public.stages t where t.race_edition_id = e.id)
    order by e.id for update of e
  );
  if cardinality(v_candidates) = 0 then return 0; end if;

  perform id from public.stages where race_edition_id = any(v_candidates) order by id for update;
  v_ids := array(
    select e.id from unnest(v_candidates) as e(id)
    where not exists (select from private.seasonal_race_editions x where x.race_edition_id = e.id)
      and not exists (select from public.race_registrations a where a.race_edition_id = e.id)
      and not exists (select from public.race_results a where a.race_edition_id = e.id)
      and not exists (
        select from public.stages t where t.race_edition_id = e.id and (
          t.status <> 'planned' or t.departure_at is null or t.departure_at <= now()
          or exists (select from public.stage_results where stage_id = t.id)
          or exists (select from public.official_stage_simulations where stage_id = t.id)
          or exists (select from public.official_stage_simulation_claims where stage_id = t.id)
          or exists (select from public.race_stage_strategies where stage_id = t.id)
          or exists (select from public.race_time_trial_rider_plans where stage_id = t.id)
          or exists (select from public.race_roster_stage_roles where stage_id = t.id)
          or exists (select from public.race_stage_equipment_assignments where stage_id = t.id)
          or exists (select from public.stage_reconnaissances where target_stage_id = t.id)
        )
      )
  );
  -- Lock in skipped editions too, so provisioning never reclones them.
  insert into private.seasonal_race_editions (race_edition_id)
  select unnest(v_candidates) on conflict do nothing;
  if cardinality(v_ids) = 0 then return 0; end if;

  insert into private.seasonal_stage_baselines
    (race_id,stage_number,distance_km,stage_type,profile_type,profile_variant,has_climb,summit_only,has_sprint,has_gpm)
  select e.race_id,t.stage_number,t.distance_km,t.stage_type,t.profile_type,
    case when r.slug like 'local-__-classic-2' and t.profile_type = 'hilly' then 'hilly_cobbles'
      else t.profile_variant end,
    flags.has_climb,flags.summit_only,flags.has_sprint,flags.has_gpm
  from public.race_editions e
  join public.stages t on t.race_edition_id = e.id
  join public.races r on r.id = e.race_id
  cross join lateral (
    select coalesce(bool_or(g.terrain_type = 'climb'),false) as has_climb,
      coalesce(min(g.end_km - g.distance_km) filter(where g.terrain_type = 'climb')
        >= t.distance_km * 0.55,false) as summit_only,
      coalesce(bool_or(p.prime_type = 'intermediate_sprint'),false) as has_sprint,
      coalesce(bool_or(p.prime_type = 'mountain'),false) as has_gpm
    -- Old cloned routes sometimes contain stale sectors beyond the finish.
    from (
      select seg.id,seg.terrain_type,seg.distance_km,sum(seg.distance_km) over(order by seg.segment_number) as end_km
      from public.stage_segments seg where seg.stage_id = t.id
    ) g left join public.stage_segment_primes p on p.stage_segment_id = g.id
    where g.end_km <= t.distance_km
  ) flags
  where e.id = any(v_ids) and not exists (
    select from private.seasonal_stage_baselines b
    where b.race_id = e.race_id and b.stage_number = t.stage_number
  ) on conflict do nothing;

  update public.race_editions e set display_name = n.label
  from public.races r join private.seasonal_race_names n on n.slug = r.slug
  where e.id = any(v_ids) and e.race_id = r.id and e.display_name is distinct from n.label;

  -- Retain the time trial and slot but prevent one team locking out the GC.
  -- Avoid firing scheduling triggers for stages whose discipline is unchanged.
  update public.stages t set stage_type = 'individual_time_trial'
  where t.race_edition_id = any(v_ids) and t.stage_type = 'team_time_trial'
    and not exists (
      select from public.stages road where road.race_edition_id = t.race_edition_id
        and road.stage_type = 'road' and road.profile_type not in ('flat','sprint')
    );

  -- Only not-yet-played sectors and their dependent primes are replaced.
  -- Stage IDs, day slots, edition IDs, historical names and results survive.
  delete from public.stage_segments g using public.stages t
  where t.race_edition_id = any(v_ids) and g.stage_id = t.id;

  with slots as (
    select t.id,t.stage_number,t.stage_type,t.name,t.race_edition_id,e.race_id,r.race_format,
      r.slug,e.display_name,b.profile_type,
      max(t.stage_number) over(partition by e.id) as last_stage,
      ('x'||substr(md5(r.slug),1,7))::bit(28)::int as race_seed
    from public.race_editions e join public.races r on r.id = e.race_id
    join public.stages t on t.race_edition_id = e.id
    join private.seasonal_stage_baselines b on b.race_id = e.race_id and b.stage_number = t.stage_number
    where e.id = any(v_ids)
  ), rotations as (
    -- Alternate two early road days where possible. Keep the final day,
    -- time trials, mountain and cobbled days in their dedicated slots.
    select race_edition_id, min(stage_number) as first_n,max(stage_number) as second_n
    from slots where stage_number < last_stage and stage_type = 'road'
      and (name = 'Étape '||stage_number or name like '% — '||stage_number)
      and profile_type in ('flat','sprint','hilly') and mod(race_seed + v_year,2) = 1
    group by race_edition_id
  ), plans as (
    select s.id,s.race_format,s.display_name,b.profile_type,b.profile_variant,b.distance_km,
      b.has_sprint,b.has_gpm,('x'||substr(md5(s.slug||':'||b.stage_number),1,7))::bit(28)::int as seed,
      case
        when s.stage_type = 'prologue' then 'prologue'
        when s.stage_type <> 'road' and b.profile_type = 'cobbles' then 'tt_cobbles'
        when s.stage_type <> 'road' then case when b.has_climb then 'tt_rolling' else 'tt_flat' end
        when b.profile_variant in ('hilly_cobbles','selective_cobbles','sprint_cobbles') then b.profile_variant
        when b.profile_type = 'cobbles' then 'selective_cobbles'
        when b.profile_type = 'mountain' and b.summit_only then 'summit'
        when b.profile_type = 'mixed' then 'hilly'
        when b.profile_type in ('sprint','flat') and b.has_gpm then 'rolling_sprint'
        else b.profile_type
      end as family
    from slots s left join rotations a on a.race_edition_id = s.race_edition_id
    join private.seasonal_stage_baselines b on b.race_id = s.race_id
      and b.stage_number = case s.stage_number when a.first_n then a.second_n
        when a.second_n then a.first_n else s.stage_number end
  ), updated as (
    update public.stages t set
      name = case when p.race_format = 'one_day' then p.display_name
        when t.name like '% — '||t.stage_number then 'Étape '||t.stage_number else t.name end,
      profile_type = p.profile_type, profile_variant = p.profile_variant,
      -- Permute the bounded offsets instead of compounding past changes.
      distance_km = round(p.distance_km *
        (array[96,102,94,105,98,106,99,104,97,101,95,103])[1+mod(p.seed/13+v_year,12)] / 100,1)
    from plans p where t.id = p.id
    returning t.id,t.distance_km,p.seed,p.family,
      (p.race_format = 'stage_race' and t.stage_type = 'road') as has_points,
      p.has_sprint,p.has_gpm
  ), sectors as materialized (
    select t.id as stage_id,t.distance_km as km,t.has_points,t.has_sprint,t.has_gpm,g.*
    from updated t cross join lateral private.seasonal_stage_sectors(t.family,t.distance_km,t.seed,v_year) g
  ), written as (
    insert into public.stage_segments
      (stage_id,segment_number,distance_km,terrain_type,surface_type,average_gradient_pct)
    select stage_id,segment_number,distance_km,terrain_type,surface_type,average_gradient_pct from sectors
    returning id,stage_id,segment_number
  ), positions as (
    select s.*,lead(terrain_type) over w as next_terrain,sum(distance_km) over w as at_km,
      count(*) filter(where terrain_type <> 'climb') over w as block
    from sectors s where has_points and (has_sprint or has_gpm)
    window w as (partition by stage_id order by segment_number)
  ), summits as (
    select stage_id,segment_number,next_terrain,
      sum(distance_km * average_gradient_pct * 10) over(partition by stage_id,block) as rise
    from positions where has_gpm and terrain_type = 'climb'
  ), sprints as (
    select distinct on (stage_id) stage_id,segment_number
    from positions where has_sprint and terrain_type = 'flat'
      and surface_type = 'asphalt' and next_terrain is not null
    order by stage_id,abs(at_km - km * 0.52),segment_number
  ), prizes as (
    select stage_id,segment_number,'sprint' as prize from sprints
    union all
    select stage_id,segment_number,case when rise >= 1200 then 'HC' when rise >= 800 then '1'
      when rise >= 450 then '2' when rise >= 250 then '3' else '4' end
    from summits where next_terrain is distinct from 'climb' and rise >= 120
  )
  insert into public.stage_segment_primes (stage_segment_id,prime_type,mountain_category,points_scale)
  select w.id,case when prize = 'sprint' then 'intermediate_sprint' else 'mountain' end,
    nullif(prize,'sprint'),case prize
      when 'sprint' then array[20,17,15,13,11,10,9,8,7,6,5,4,3,2,1]::smallint[]
      when 'HC' then array[20,15,12,10,8,6,4,2]::smallint[]
      when '1' then array[10,8,6,4,2,1]::smallint[]
      when '2' then array[5,3,2,1]::smallint[]
      when '3' then array[2,1]::smallint[]
      when '4' then array[1]::smallint[] end
  from written w join prizes using (stage_id,segment_number);

  if exists (
    select from public.stages t
    where t.race_edition_id = any(v_ids) and t.distance_km is distinct from (
      select sum(g.distance_km) from public.stage_segments g where g.stage_id = t.id
    )
  ) then raise exception 'Incomplete seasonal race route'; end if;
  return cardinality(v_ids);
end;
$apply$;
revoke all on function private.apply_seasonal_race_designs(uuid,uuid,boolean) from public, anon, authenticated, service_role;

-- Install calendar hooks
-- Extend the current builders in place. Fail closed if another release
-- has changed their definitions. Keep S1-S6 and the GT rotation intact.
do $hooks$
declare
  v_builder regprocedure := 'public.provision_season_race_calendar(uuid,uuid)'::regprocedure;
  v_cleanup regprocedure := 'private.remove_obsolete_cloned_stage_segments(uuid,uuid)'::regprocedure;
  v_local regprocedure := 'private.ensure_local_race_calendar_for_country(uuid,uuid)'::regprocedure;
  v_validator regprocedure := 'private.validate_national_federation_race_blueprint(uuid,uuid,text,text,integer,text,jsonb)'::regprocedure;
  v_def text;
  v_anchor text;
begin
  if exists (
    select from (values
      (v_builder, '675392baefd4176b3e035bbceb4f1f47'),
      (v_cleanup, '28317ffc2eabfcfc4e897dfe7547ae37'),
      (v_local, '96bc890c86ec3eb07dd75f8e38f440b8'),
      (v_validator, 'b17612f526a36600bc19b380d370228f')
    ) as reviewed(proc,checksum)
    join pg_proc on pg_proc.oid = reviewed.proc
    where md5(replace(pg_proc.prosrc,chr(13),'')) <> reviewed.checksum
  ) then raise exception 'Unexpected calendar builder version.'; end if;

  v_def := replace(pg_get_functiondef(v_builder),chr(13),'');
  v_def := replace(v_def,'display_name = excluded.display_name,',
    $patch$display_name = case when exists (
      select from private.seasonal_race_editions x where x.race_edition_id = race_editions.id
    ) then race_editions.display_name else excluded.display_name end,$patch$);
  -- Same exclusion in the stage, segment and prime cloning queries.
  v_anchor := 'and not exists (select 1 from private.grand_tour_profile_rotations rotation where rotation.race_edition_id = target_edition.id)';
  v_def := replace(v_def,v_anchor,v_anchor||'
   and not exists (select from private.seasonal_race_editions x where x.race_edition_id = target_edition.id)');
  -- When a whole edition already has templates, write its new sectors
  -- immediately. The exclusions above avoid cloning then deleting a full
  -- season of segments and prizes. The final pass picks up new races.
  v_anchor := '    day_slot = excluded.day_slot;';
  v_def := replace(v_def,v_anchor,v_anchor||'
  perform private.apply_seasonal_race_designs(p_target_season_id, null, true);');
  -- The old fixed-distance S5 writers are only for bootstrapping the
  -- calendar. They would overwrite the new routes or reject a new distance.
  v_def := replace(v_def,$old$  perform private.apply_s5_cobbled_profiles(p_target_season_id);
  perform private.apply_s5_hybrid_calendar(p_target_season_id);
  perform private.repair_hauts_plateaux_opening_route(p_target_season_id);$old$,
    $patch$  if not exists (select from public.seasons where id = p_target_season_id and game_year >= 7)
    or not exists (select from private.seasonal_stage_baselines) then
    perform private.apply_s5_cobbled_profiles(p_target_season_id);
    perform private.apply_s5_hybrid_calendar(p_target_season_id);
    perform private.repair_hauts_plateaux_opening_route(p_target_season_id);
  end if;$patch$);
  v_anchor := '  perform private.refresh_cobbles_hills_profile_labels(p_target_season_id);';
  v_def := replace(v_def,v_anchor,'  perform private.apply_seasonal_race_designs(p_target_season_id);'||chr(10)||v_anchor);
  if regexp_count(v_def,'private[.]seasonal_race_editions') <> 4
    or position('private.seasonal_stage_baselines' in v_def) = 0
    or regexp_count(v_def,'private[.]apply_seasonal_race_designs') <> 2 then
    raise exception 'Incomplete seasonal calendar hooks.';
  end if;
  execute v_def;

  v_def := pg_get_functiondef(v_cleanup);
  v_anchor := 'and target_edition.season_id = p_target_season_id';
  execute replace(v_def,v_anchor,v_anchor||'
      and not exists (select from private.seasonal_race_editions x where x.race_edition_id = target_edition.id)');

  v_def := pg_get_functiondef(v_local);
  v_anchor := '    v_start_day := private.find_free_standard_race_start_day(';
  v_def := replace(v_def,v_anchor,$patch$    if exists (select from private.seasonal_race_editions x where x.race_edition_id = v_edition_id) then
      continue;
    end if;
$patch$||v_anchor);
  v_def := replace(v_def,'  perform private.apply_s5_local_hybrid_profiles(p_season_id,p_country_id);',
    $patch$  if v_season.game_year >= 7 then
    perform private.apply_seasonal_race_designs(p_season_id,p_country_id);
  else
    perform private.apply_s5_local_hybrid_profiles(p_season_id,p_country_id);
  end if;$patch$);
  execute v_def;

  -- Validate authored projects on the server as well as in the workshop.
  -- Existing votes and approved routes belong to the federation.
  v_def := pg_get_functiondef(v_validator);
  v_anchor := '  v_slot_index := (p_start_day_number - 1) * 2';
  v_def := overlay(v_def placing $patch$  if v_game_year >= 7 and p_race_format = 'stage_race'
    and exists (select from jsonb_array_elements(p_stage_blueprint) s where s->>'stageType' = 'team_time_trial')
    and not exists (select from jsonb_array_elements(p_stage_blueprint) s
      where s->>'stageType' = 'road' and s->>'profileType' in ('hilly','mountain','cobbles','mixed'))
    and not exists (select from public.national_federation_race_projects f
      where f.id = p_project_id and f.status in ('voting','scheduled','active')) then
    raise exception 'Un tour sans étape en ligne sélective doit utiliser un contre-la-montre individuel plutôt que par équipes.';
  end if;
$patch$ from position(v_anchor in v_def) for 0);
  execute v_def;
end;
$hooks$;

-- S7 may have been provisioned before this release. Do not rerun scheduling
-- and never touch any active season, including active season 6.
do $backfill$
declare
  v_season record;
  v_count int;
begin
  for v_season in select id,game_year from public.seasons
    where game_year >= 7 and status = 'planned' order by game_year
  loop
    v_count := private.apply_seasonal_race_designs(v_season.id);
    raise notice 'Season %: % standard editions prepared', v_season.game_year,v_count;
  end loop;
end;
$backfill$;
set constraints all immediate;
commit;
