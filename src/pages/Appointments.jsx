import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Plus, Trash2, Calendar as CalendarIcon, Clock, Pencil, Phone, ChevronLeft, ChevronRight, List, CalendarDays } from 'lucide-react';
import { useSync } from '../contexts/SyncContext'; 
import { useLanguage } from '../LanguageContext'; 
import { translations } from '../translations';
import { useToast, SearchInput } from '../components/ui';
import AppointmentForm from '../components/AppointmentForm';
import { aptName, aptPhone, aptPlate, aptTitle, aptVehicle, timePart } from '../lib/appointment';
import { readCache, resolveWorkshopId, writeCache } from '../lib/workshop';
import { formatDate, matches, todayISO } from '../lib/format'; 
import { L } from '../lib/i18n';

export default function Appointments() {
  const { isOnline, addToQueue } = useSync(); 
  
  const { language } = useLanguage();
  const t = translations[language] || translations.en;
  const toast = useToast();

  const [appointments, setAppointments] = useState([]);
  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [clients, setClients] = useState([]);
  const [form, setForm] = useState(null); // { id } an appointment, { date, client, car } a new one
  const showForm = !!form;

  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState('calendar'); 
  const [listSearch, setListSearch] = useState('');

  const monthNamesEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthNamesAl = ["Janar", "Shkurt", "Mars", "Prill", "Maj", "Qershor", "Korrik", "Gusht", "Shtator", "Tetor", "Nëntor", "Dhjetor"];
  
  // Përdorim ditë të shkurtra për t'u përshtatur mirë në telefon
  const dayNamesEn = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const dayNamesAl = ["Hën", "Mar", "Mër", "Enj", "Pre", "Sht", "Die"];

  const monthNamesFr = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  const dayNamesFr = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const currentMonths = L(monthNamesAl, monthNamesEn, monthNamesFr);
  const currentDays = L(dayNamesAl, dayNamesEn, dayNamesFr);

  useEffect(() => { fetchData(); }, []);

  // /appointments?client=<id>&car=<id>: "New appointment" from a client's profile
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get('client');
    if (!id || loading) return;
    const client = clients.find(c => c.id === id);
    if (client) setForm({ client, car: cars.find(c => c.id === searchParams.get('car')) });
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, loading, clients, cars]);

  async function fetchData() {
    setLoading(true);

    if (!isOnline) {
      const cachedApts = localStorage.getItem('sonic_appointments_cache');
      const cachedCars = localStorage.getItem('sonic_cars_cache');
      
      if (cachedApts) setAppointments(JSON.parse(cachedApts));
      if (cachedCars) setCars(JSON.parse(cachedCars));
      setClients(readCache('sonic_clients_cache', []));
      
      setLoading(false);
      return; 
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: profile } = await supabase.from('profiles').select('workshop_id').eq('id', user.id).single();
      
      if (profile) {
        const { data: aptData } = await supabase.from('appointments')
          .select('*, cars(make, model, plate, clients(full_name, phone)), clients(full_name, phone)')
          .eq('workshop_id', profile.workshop_id)
          .order('appointment_date', { ascending: true }); 
        
        setAppointments(aptData || []);
        localStorage.setItem('sonic_appointments_cache', JSON.stringify(aptData || []));

        const { data: clientData } = await supabase.from('clients')
          .select('id, full_name, phone').eq('workshop_id', profile.workshop_id).order('full_name');
        setClients(clientData || []);

        const { data: carData } = await supabase.from('cars')
          .select('id, make, model, year, plate, vin, client_id, clients(full_name, phone)')
          .eq('workshop_id', profile.workshop_id)
          .order('plate');
        
        setCars(carData || []);
        localStorage.setItem('sonic_cars_cache', JSON.stringify(carData || []));
      }
    } catch (error) {
      console.error("Fetch error (fallback to cache):", error);
      const cachedApts = localStorage.getItem('sonic_appointments_cache');
      if (cachedApts) setAppointments(JSON.parse(cachedApts));
    }
    setLoading(false);
  }

  function handleEdit(apt) {
    setForm({ id: apt.id });
    setCurrentDate(new Date(apt.appointment_date));
  }

  function openFormForDay(day) {
    setForm({ date: todayISO(new Date(currentDate.getFullYear(), currentDate.getMonth(), day)) });
  }

  async function handleDelete(id) {
    const confirmMsg = L('Jeni i sigurt që dëshironi ta fshini këtë termin?', 'Are you sure you want to delete this appointment?', 'Voulez-vous vraiment supprimer ce rendez-vous ?');
      
    if (window.confirm(confirmMsg)) {
      if (!isOnline) {
        setAppointments(prev => prev.filter(apt => apt.id !== id));
        
        const existingCache = JSON.parse(localStorage.getItem('sonic_appointments_cache') || '[]');
        const updatedCache = existingCache.filter(apt => apt.id !== id);
        localStorage.setItem('sonic_appointments_cache', JSON.stringify(updatedCache));

        if (!id.toString().startsWith('temp-')) {
          addToQueue('appointments', 'DELETE', { id });
          toast.info(L('Offline: Termini u fshi lokalisht. Do të sinkronizohet kur të kthehet interneti.', 'Offline: Appointment deleted locally. Will sync to cloud when internet returns.', 'Hors ligne : rendez-vous supprimé localement. Il sera synchronisé au retour d’Internet.'));
        }
        setForm(null);
        return; 
      }

      try {
        const { error } = await supabase.from('appointments').delete().eq('id', id);
        if (error) throw error;
        setForm(null);
        fetchData();
      } catch (error) {
        toast.error((L('Gabim gjatë fshirjes: ', 'Error deleting appointment: ', 'Erreur lors de la suppression du rendez-vous : ')) + error.message);
      }
    }
  }

  // Saves on the server, or in the offline queue. `linked` are the profiles shown until the next load.
  async function store(id, values, linked, isNew) {
    if (isOnline) {
      const { error } = isNew
        ? await supabase.from('appointments').insert([{ id, ...values }])
        : await supabase.from('appointments').update(values).eq('id', id);
      if (error) throw error;
    } else {
      addToQueue('appointments', isNew ? 'INSERT' : 'UPDATE', { id, ...values });
    }
    const profiles = {
      ...('car_id' in values ? { cars: linked.car || null } : {}),
      ...('client_id' in values ? { clients: linked.client || null } : {}),
    };
    setAppointments(prev => {
      const next = (isNew ? [...prev, { id, created_at: new Date().toISOString(), ...values, ...profiles }]
        : prev.map(x => (x.id === id ? { ...x, ...values, ...profiles } : x)))
        .sort((x, y) => new Date(x.appointment_date) - new Date(y.appointment_date));
      writeCache('sonic_appointments_cache', next);
      return next;
    });
  }

  async function handleSave(values, linked) {
    try {
      const isNew = !form.id;
      const workshopId = await resolveWorkshopId(isOnline);
      if (!workshopId) throw new Error(L("Nuk u gjet ID e Ofiçinës. Lidhu pak me Wi-Fi.", "Could not find Workshop ID. Please connect to Wi-Fi briefly.", "Identifiant du garage introuvable. Connectez-vous brièvement au Wi-Fi."));
      await store(form.id || crypto.randomUUID(), { ...values, workshop_id: workshopId }, linked, isNew);
      if (isOnline) toast.success(L('Termini u ruajt.', 'Appointment saved.', 'Rendez-vous enregistré.'));
      else toast.info(L('Offline: termini u ruajt lokalisht dhe do të sinkronizohet.', 'Offline: appointment saved locally and will sync.', 'Hors ligne : rendez-vous enregistré localement, il sera synchronisé.'));
      setCurrentDate(new Date(values.appointment_date));
      setListSearch('');
      setForm(null);
    } catch (error) { toast.error((L('Gabim: ', 'Error: ', 'Erreur : ')) + error.message); }
  }

  // Profiles created from the open appointment are linked to it at once
  async function handleLink(id, values, linked) {
    try {
      await store(id, values, linked, false);
    } catch (error) { toast.error((L('Lidhja nuk u ruajt: ', 'The link was not saved: ', 'L’association n’a pas été enregistrée : ')) + error.message); }
  }

  function handleProfiles({ client, car }) {
    // The clients page reads this cache when offline
    const cached = readCache('sonic_clients_cache', []);
    if (client) {
      setClients(prev => [...prev.filter(c => c.id !== client.id), client]);
      writeCache('sonic_clients_cache', [client, ...cached.filter(c => c.id !== client.id)]);
    }
    if (car) {
      writeCache('sonic_clients_cache', cached.map(c => (c.id === car.client_id ? { ...c, cars: [...(c.cars || []).filter(x => x.id !== car.id), car] } : c)));
      setCars(prev => {
        const next = [...prev.filter(c => c.id !== car.id), car];
        writeCache('sonic_cars_cache', next);
        return next;
      });
    }
  }

  function formatDateTime(isoString) {
    return { date: formatDate(isoString), time: timePart(isoString) };
  }

  const currentYear = currentDate.getFullYear();
  const currentMonthIndex = currentDate.getMonth();
  const daysInMonth = new Date(currentYear, currentMonthIndex + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonthIndex, 1).getDay();
  const startDayIndex = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;

  const nextMonth = () => setCurrentDate(new Date(currentYear, currentMonthIndex + 1, 1));
  const prevMonth = () => setCurrentDate(new Date(currentYear, currentMonthIndex - 1, 1));
  const goToday = () => setCurrentDate(new Date());

  const filteredAppointments = appointments.filter(apt => matches(listSearch,
    aptPlate(apt), aptVehicle(apt), aptName(apt), aptPhone(apt), apt.guest_vin, apt.description));

  const getAppointmentsForDay = (day) => {
    return appointments.filter(apt => {
      const d = new Date(apt.appointment_date);
      return d.getDate() === day && d.getMonth() === currentMonthIndex && d.getFullYear() === currentYear;
    });
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.page_title_appointments || (L('Terminet', 'Appointments', 'Rendez-vous'))}</h1>
          <p className="page-subtitle">{t.page_desc_appointments || (L('Planifiko dhe menaxho vizitat e ardhshme në garazh', 'Schedule and manage upcoming garage visits', 'Planifiez et gérez les prochaines visites à l’atelier'))}</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Calendar/List Toggle */}
          <div className="flex bg-gray-100 border border-gray-200 p-0.5 rounded-md w-full sm:w-auto justify-center">
            <button onClick={() => setViewMode('calendar')} className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 h-8 px-3 rounded font-medium text-[13px] transition-colors ${viewMode === 'calendar' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              <CalendarDays size={15}/> <span>{L('Kalendar', 'Calendar', 'Calendrier')}</span>
            </button>
            <button onClick={() => setViewMode('list')} className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 h-8 px-3 rounded font-medium text-[13px] transition-colors ${viewMode === 'list' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              <List size={15}/> <span>{L('Listë', 'List', 'Liste')}</span>
            </button>
          </div>

          {!showForm && (
            <button onClick={() => setForm({})} className="btn btn-primary flex-1 sm:flex-none">
              <Plus size={16} /> {L('Termin i ri', 'New appointment', 'Nouveau rendez-vous')}
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <AppointmentForm key={form.id || form.date || form.client?.id || 'new'} appointment={appointments.find(x => x.id === form.id)} initialDate={form.date} initialClient={form.client} initialCar={form.car}
          appointments={appointments} cars={cars} clients={clients}
          onSave={handleSave} onLink={handleLink} onDelete={handleDelete} onCancel={() => setForm(null)} onProfilesChanged={handleProfiles} />
      )}

      {/* PAMJA KALENDAR (RESPONSIVE) */}
      {!showForm && viewMode === 'calendar' && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-8 animate-fade-in w-full">
          {/* Calendar Header */}
          <div className="p-3 md:p-4 border-b bg-gray-50 flex items-center justify-between">
            <h2 className="text-lg md:text-xl font-semibold text-gray-800">
              {currentMonths[currentMonthIndex]} {currentYear}
            </h2>
            <div className="flex gap-1 md:gap-2">
              <button onClick={prevMonth} className="p-1.5 md:p-2 bg-white border border-gray-300 rounded hover:bg-gray-100 text-gray-600"><ChevronLeft size={20}/></button>
              <button onClick={goToday} className="px-3 md:px-4 py-1.5 md:py-2 bg-white border border-gray-300 rounded font-bold text-xs md:text-sm hover:bg-gray-100 text-gray-700">
                {L('Sot', 'Today', 'Aujourd’hui')}
              </button>
              <button onClick={nextMonth} className="p-1.5 md:p-2 bg-white border border-gray-300 rounded hover:bg-gray-100 text-gray-600"><ChevronRight size={20}/></button>
            </div>
          </div>
          
          {/* Calendar Grid Container (Fluid width, no horizontal scroll) */}
          <div className="w-full border-b border-gray-200">
            {/* Days Header */}
            <div className="grid grid-cols-7 border-b border-gray-200 bg-white">
              {currentDays.map((dayName, i) => (
                <div key={i} className="p-1 md:p-3 text-center text-[10px] md:text-xs font-semibold text-gray-400 uppercase tracking-wider border-r last:border-r-0">
                  {dayName}
                </div>
              ))}
            </div>
            
            {/* Days Grid */}
            <div className="grid grid-cols-7 bg-gray-100 gap-px">
              {/* Pad empty days at start of month */}
              {Array.from({ length: startDayIndex }).map((_, i) => (
                <div key={`empty-${i}`} className="bg-gray-50 min-h-[80px] md:min-h-[120px] p-1 md:p-2"></div>
              ))}
              
              {/* Render Actual Days */}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dayApts = getAppointmentsForDay(dayNum);
                const isToday = new Date().getDate() === dayNum && new Date().getMonth() === currentMonthIndex && new Date().getFullYear() === currentYear;

                return (
                  <div 
                    key={dayNum} 
                    onClick={(e) => {
                      if(e.target === e.currentTarget || e.target.tagName === 'DIV') openFormForDay(dayNum);
                    }}
                    className={`bg-white min-h-[80px] md:min-h-[120px] p-1 md:p-2 flex flex-col gap-1 border-r border-b cursor-pointer hover:bg-blue-50/30 transition-colors ${isToday ? 'bg-blue-50/50' : ''}`}
                  >
                    <span className={`text-xs md:text-sm font-bold w-5 h-5 md:w-7 md:h-7 flex items-center justify-center rounded mb-1 ${isToday ? 'bg-blue-600 text-white shadow-md' : 'text-gray-500'}`}>
                      {dayNum}
                    </span>
                    
                    {dayApts.map(apt => {
                      const { time } = formatDateTime(apt.appointment_date);
                      
                      let badgeColor = "bg-gray-100 text-gray-700 border-gray-200";
                      if (apt.status === "Scheduled") badgeColor = "bg-blue-50 text-blue-700 border-blue-200";
                      if (apt.status === "In Progress") badgeColor = "bg-orange-50 text-orange-700 border-orange-200";
                      if (apt.status === "Completed") badgeColor = "bg-green-50 text-green-700 border-green-200";
                      if (apt.status === "Cancelled") badgeColor = "bg-red-50 text-red-700 border-red-200";

                      return (
                        <div 
                          key={apt.id} 
                          onClick={(e) => { e.stopPropagation(); handleEdit(apt); }}
                          className={`text-[9px] md:text-xs p-1 md:p-1.5 rounded border md:border-l-4 cursor-pointer hover:brightness-95 transition-all mb-1 ${badgeColor} shadow-sm`}
                        >
                          <div className="font-bold whitespace-nowrap overflow-hidden text-ellipsis leading-tight">
                            {time} <span className="hidden md:inline">- {aptName(apt) || aptVehicle(apt)}</span>
                          </div>
                          <div className="md:hidden overflow-hidden whitespace-nowrap leading-tight">{aptName(apt) || aptVehicle(apt)}</div>
                          <div className="hidden md:block whitespace-nowrap overflow-hidden text-ellipsis opacity-80 text-[10px]">
                            {aptName(apt) ? aptVehicle(apt) : aptPlate(apt)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* PAMJA LISTË */}
      {!showForm && viewMode === 'list' && (
        <SearchInput className="mb-4 md:max-w-md" value={listSearch} onChange={setListSearch}
          placeholder={L('Kërko: targa, klienti, telefoni…', 'Search: plate, client, phone…', 'Rechercher : immatriculation, client, téléphone…')} />
      )}
      {!showForm && viewMode === 'list' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-fade-in">
          {!loading && listSearch && filteredAppointments.length === 0 && (
            <p className="col-span-full text-sm text-gray-500">{L('Asnjë termin nuk u gjet.', 'No appointments found.', 'Aucun rendez-vous trouvé.')}</p>
          )}
          {loading ? <p>{L('Duke ngarkuar...', 'Loading...', 'Chargement…')}</p> : filteredAppointments.map(apt => {
            const { date, time } = formatDateTime(apt.appointment_date);
            
            let statusColor = "bg-gray-100 text-gray-700";
            if (apt.status === "Scheduled") statusColor = "bg-blue-100 text-blue-700";
            if (apt.status === "In Progress") statusColor = "bg-orange-100 text-orange-700";
            if (apt.status === "Completed") statusColor = "bg-green-100 text-green-700";
            if (apt.status === "Cancelled") statusColor = "bg-red-100 text-red-700";

            const displayStatus = {
              'Scheduled': L('E Planifikuar', 'Scheduled', 'Planifié'),
              'In Progress': L('Në Proces', 'In Progress', 'En cours'),
              'Completed': L('Përfunduar', 'Completed', 'Terminé'),
              'Cancelled': L('Anuluar', 'Cancelled', 'Annulé')
            }[apt.status] || apt.status;

            return (
              <div key={apt.id} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition-shadow flex flex-col">
                <div className="p-4 border-b bg-gray-50 flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2 text-gray-800 font-semibold mb-1">
                      <CalendarIcon size={16} className="text-blue-500"/> {date}
                    </div>
                    <div className="flex items-center gap-2 text-gray-600 text-sm font-bold">
                      <Clock size={16} className="text-blue-500"/> {time}
                    </div>
                  </div>
                  <span className={`px-2 py-1 rounded text-[10px] font-semibold uppercase tracking-wider ${statusColor}`}>
                    {displayStatus}
                  </span>
                </div>
                
                <div className="p-4 flex-1">
                  <h3 className="font-bold text-gray-900 mb-1">{aptTitle(apt)}</h3>
                  {aptPlate(apt) && <p className="text-sm font-mono text-gray-500 mb-1">{aptPlate(apt)}</p>}
                  {aptPhone(apt) && <a href={`tel:${aptPhone(apt)}`} className="text-sm text-blue-700 flex items-center gap-2"><Phone size={14}/> {aptPhone(apt)}</a>}
                  {!apt.car_id && <span className="badge badge-amber mt-2">{L('Pa profil të lidhur', 'Not linked to a profile', 'Sans profil associé')}</span>}
                  {apt.description && (
                    <div className="mt-3 bg-gray-50 p-3 rounded-lg border border-gray-100 text-sm text-gray-600">
                      <p className="font-bold text-xs uppercase tracking-wider text-gray-400 mb-1">{L('Arsyeja e vizitës', 'Reason for visit', 'Motif de la visite')}</p>
                      {apt.description}
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-gray-100 flex gap-2 bg-white">
                  <button onClick={() => handleEdit(apt)} className="btn btn-secondary btn-sm flex-1">
                    <Pencil size={16}/> {L('Hap', 'Open', 'Ouvrir')}
                  </button>
                  <button onClick={() => handleDelete(apt.id)} className="btn btn-danger btn-sm"><Trash2 size={16}/></button>
                </div>
              </div>
            )
          })}
          {!loading && appointments.length === 0 && (
            <div className="col-span-full p-8 text-center text-gray-500 italic bg-white rounded-xl border border-dashed">
              {t.no_appointments || (L('Nuk ka termine të planifikuara.', 'No appointments scheduled.', 'Aucun rendez-vous planifié.'))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}