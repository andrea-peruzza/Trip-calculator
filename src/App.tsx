import React, { useState } from 'react';
import { Coordinates, ConsumptionUnit, FuelPrices, FuelType, RouteCalculationResult, VehiclePreset, VehicleType, CarDatasetEntry, WaypointItem } from './types';
import { CAR_DATASET } from './data/carDatasetService';
import { DEFAULT_FUEL_PRICES, fetchRealTimeFuelPrices } from './services/fuelService';
import { calculateRoute } from './services/routingService';
import { LocationInput } from './components/LocationInput';
import { VehicleSelector } from './components/VehicleSelector';
import { CostSummary } from './components/CostSummary';
import { MapView } from './components/Map';
import { Route, ArrowUpDown, Sparkles, AlertCircle, Coins, Plus, Trash2 } from 'lucide-react';

// Fiat Punto TwinAir 0.9L dal dataset come veicolo di default
const DEFAULT_PUNTO_TWINAIR: CarDatasetEntry = CAR_DATASET.find(
  c => c.id === 'car-970' || (c.make === 'Fiat' && c.model === 'Punto TwinAir')
) || {
  id: 'car-970',
  make: 'Fiat',
  model: 'Punto TwinAir',
  fullName: 'Fiat Punto TwinAir 0.9L',
  engineSize: 0.9,
  cylinders: 2,
  fuel: 'E/N',
  fuelConsumptionComb: 7.48,
  co2Emissions: 98,
  fuelConsumptionGPL: 8.25
};

export function App() {
  // Punti di partenza e arrivo (inizialmente vuoti)
  const [originName, setOriginName] = useState('');
  const [originCoords, setOriginCoords] = useState<Coordinates | null>(null);

  const [destName, setDestName] = useState('');
  const [destCoords, setDestCoords] = useState<Coordinates | null>(null);

  // Tappe intermedie
  const [waypoints, setWaypoints] = useState<WaypointItem[]>([]);

  // Stato Mezzo e Carburante: Fiat Punto TwinAir 0.9 bifuel (10% benzina, 90% gpl)
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('custom');
  const [selectedPreset, setSelectedPreset] = useState<VehiclePreset | null>(null);
  const [selectedCarDataset, setSelectedCarDataset] = useState<CarDatasetEntry | null>(DEFAULT_PUNTO_TWINAIR);
  
  const [fuelType, setFuelType] = useState<FuelType>('lpg');
  const [consumption, setConsumption] = useState<number>(DEFAULT_PUNTO_TWINAIR.fuelConsumptionComb || 7.48);
  const [consumptionGPL, setConsumptionGPL] = useState<number>(DEFAULT_PUNTO_TWINAIR.fuelConsumptionGPL || 8.25);
  const [consumptionUnit, setConsumptionUnit] = useState<ConsumptionUnit>('l/100km');
  const [co2PerKm, setCo2PerKm] = useState<number | null>(DEFAULT_PUNTO_TWINAIR.co2Emissions || 98);
  
  const [fuelPrices, setFuelPrices] = useState<FuelPrices>(DEFAULT_FUEL_PRICES);
  // Rapporto bifuel 90% GPL e 10% benzina
  const initialRatioGpl = 0.90;
  const initialCombinedPrice = Math.round((initialRatioGpl * DEFAULT_FUEL_PRICES.lpg + (1 - initialRatioGpl) * DEFAULT_FUEL_PRICES.petrol) * 1000) / 1000;
  const [fuelPrice, setFuelPrice] = useState<number>(initialCombinedPrice);
  const [customPetrolPrice, setCustomPetrolPrice] = useState<number>(DEFAULT_FUEL_PRICES.petrol);
  const [customLpgPrice, setCustomLpgPrice] = useState<number>(DEFAULT_FUEL_PRICES.lpg);

  // Opzioni avanzate
  const [avoidTolls, setAvoidTolls] = useState<boolean>(false);
  const [hasMotoDiscount, setHasMotoDiscount] = useState<boolean>(false);
  const [bifuelRatio, setBifuelRatio] = useState<number>(90);
  const [passengers, setPassengers] = useState<number>(1);
  const [isRoundTrip, setIsRoundTrip] = useState<boolean>(false);

  // Risultato Calcolo Percorso
  const [routeResult, setRouteResult] = useState<RouteCalculationResult | null>(null);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState<number>(0);
  const [isLoadingRoute, setIsLoadingRoute] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Funzione per aggiornare i prezzi MIMIT in tempo reale
  const updateRealTimePrices = async () => {
    try {
      const livePrices = await fetchRealTimeFuelPrices();
      setFuelPrices(livePrices);

      // Aggiorna i prezzi predefiniti associati al tipo di carburante corrente
      setFuelPrice((prevPrice) => {
        // Se è selezionata una vettura bifuel E/N, ricalcola il prezzo combinato con le medie live MIMIT
        if (selectedCarDataset && selectedCarDataset.fuel === 'E/N') {
          const ratio = bifuelRatio / 100;
          return Math.round((ratio * livePrices.lpg + (1 - ratio) * livePrices.petrol) * 1000) / 1000;
        }
        if (fuelType === 'petrol') return livePrices.petrol;
        if (fuelType === 'diesel') return livePrices.diesel;
        if (fuelType === 'lpg') return livePrices.lpg;
        if (fuelType === 'cng') return livePrices.cng;
        if (fuelType === 'electric') return livePrices.electricFast;
        return prevPrice;
      });

      setCustomPetrolPrice((prev) => (Math.abs(prev - DEFAULT_FUEL_PRICES.petrol) < 0.001 ? livePrices.petrol : prev));
      setCustomLpgPrice((prev) => (Math.abs(prev - DEFAULT_FUEL_PRICES.lpg) < 0.001 ? livePrices.lpg : prev));
    } catch (e) {
      console.warn('Errore aggiornamento prezzi carburante:', e);
    }
  };

  // Gestione aggiunta/rimozione tappe
  const handleAddWaypoint = () => {
    const newId = `wp-${Date.now()}`;
    setWaypoints([...waypoints, { id: newId, name: '', coords: null }]);
  };

  const handleUpdateWaypoint = (index: number, name: string, coords: Coordinates | null) => {
    const updated = [...waypoints];
    updated[index] = { ...updated[index], name, coords };
    setWaypoints(updated);
  };

  const handleRemoveWaypoint = (index: number) => {
    const updated = waypoints.filter((_, idx) => idx !== index);
    setWaypoints(updated);
  };

  // Scambia partenza e arrivo (e inverte le tappe)
  const handleSwapLocations = () => {
    const tempName = originName;
    const tempCoords = originCoords;
    setOriginName(destName);
    setOriginCoords(destCoords);
    setDestName(tempName);
    setDestCoords(tempCoords);
    setWaypoints([...waypoints].reverse());
  };

  // Esegui calcolo del percorso e pedaggi
  const handleCalculate = async (overrideAvoidTolls?: boolean, currentWaypoints = waypoints) => {
    if (!originCoords || !destCoords) {
      setErrorMessage('Seleziona una città di partenza e una di arrivo valide.');
      return;
    }

    setIsLoadingRoute(true);
    setErrorMessage(null);

    // Recupera i prezzi MIMIT aggiornati a ogni richiesta di calcolo della tratta
    updateRealTimePrices();

    const shouldAvoidTolls = overrideAvoidTolls !== undefined ? overrideAvoidTolls : avoidTolls;

    try {
      const res = await calculateRoute(
        originCoords,
        destCoords,
        originName,
        destName,
        vehicleType,
        hasMotoDiscount,
        shouldAvoidTolls,
        currentWaypoints
      );
      setRouteResult(res);
      setSelectedRouteIndex(0);
    } catch (err: any) {
      setErrorMessage(err.message || 'Errore durante il calcolo dell\'itinerario.');
    } finally {
      setIsLoadingRoute(false);
    }
  };

  // Calcola automaticamente all'avvio solo se sono presenti sia partenza che arrivo
  React.useEffect(() => {
    updateRealTimePrices();
    if (originCoords && destCoords) {
      handleCalculate();
    }
  }, []);

  const availableRoutes = routeResult
    ? [routeResult, ...(routeResult.alternatives || [])]
    : [];
  const activeRoute = availableRoutes[selectedRouteIndex] || routeResult;

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 pb-12">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-center">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">
            Trip Calculator
          </h1>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Colonna Sinistra: Form e Controlli (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            {/* Box Itinerario */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-blue-600" />
                  Itinerario di Viaggio
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddWaypoint}
                    className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition text-xs flex items-center gap-1 font-semibold cursor-pointer"
                    title="Aggiungi una tappa intermedia"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Aggiungi Tappa</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSwapLocations}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition text-xs flex items-center gap-1 font-medium cursor-pointer"
                    title="Inverti partenza e arrivo"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>Inverti</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <LocationInput
                  label="Partenza"
                  placeholder="Es. Milano, Roma, Napoli..."
                  value={originName}
                  onChange={(name, coords) => {
                    setOriginName(name);
                    setOriginCoords(coords);
                  }}
                  accentColor="text-emerald-500"
                />

                {/* Tappe Intermedie */}
                {waypoints.map((wp, idx) => (
                  <div key={wp.id} className="relative flex items-center gap-2">
                    <div className="flex-1">
                      <LocationInput
                        label={`Tappa ${idx + 1}`}
                        placeholder="Es. Bologna, Modena, Firenze..."
                        value={wp.name}
                        onChange={(name, coords) => handleUpdateWaypoint(idx, name, coords)}
                        accentColor="text-amber-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveWaypoint(idx)}
                      className="mt-5 p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer shrink-0"
                      title="Rimuovi tappa"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                <LocationInput
                  label="Arrivo"
                  placeholder="Es. Bologna, Firenze, Venezia..."
                  value={destName}
                  onChange={(name, coords) => {
                    setDestName(name);
                    setDestCoords(coords);
                  }}
                  accentColor="text-rose-500"
                />

                {/* Opzione Evita Pedaggi */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-500" />
                    <div>
                      <span className="text-xs font-semibold text-slate-700">Evita pedaggi</span>
                      <p className="text-[10px] text-slate-400">Privilegia strade statali e percorsi gratuiti</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !avoidTolls;
                      setAvoidTolls(next);
                      if (originCoords && destCoords) {
                        handleCalculate(next);
                      }
                    }}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-200 ease-in-out cursor-pointer ${
                      avoidTolls ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition duration-200 ease-in-out ${
                        avoidTolls ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => handleCalculate()}
                disabled={isLoadingRoute || !originCoords || !destCoords}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-bold text-sm rounded-xl transition shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoadingRoute ? (
                  <span>Calcolo percorso in corso...</span>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Calcola Costi e Pedaggi</span>
                  </>
                )}
              </button>

              {/* Selettore Percorsi Alternativi se disponibili */}
              {availableRoutes.length > 1 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Percorsi disponibili:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {availableRoutes.map((r, idx) => {
                      const isSelected = selectedRouteIndex === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedRouteIndex(idx)}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/70 shadow-xs ring-1 ring-blue-400'
                              : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className={`text-xs font-bold truncate ${isSelected ? 'text-blue-900' : 'text-slate-800'}`}>
                              {r.routeName || `Percorso ${idx + 1}`}
                            </span>
                            {r.tollCost === 0 ? (
                              <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full shrink-0">
                                Gratis
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full shrink-0">
                                €{r.tollCost.toFixed(2)} pedaggio
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                            <span className="font-semibold text-slate-700">{r.distanceKm} km</span>
                            <span>•</span>
                            <span>{Math.floor(r.durationMinutes / 60) > 0 ? `${Math.floor(r.durationMinutes / 60)}h ` : ''}{r.durationMinutes % 60}m</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Box Mezzo e Carburante */}
            <VehicleSelector
              vehicleType={vehicleType}
              onVehicleTypeChange={setVehicleType}
              selectedPresetId={selectedPresetId}
              onPresetChange={(preset) => {
                setSelectedPreset(preset);
                setSelectedPresetId(preset ? preset.id : 'custom');
              }}
              selectedCarDataset={selectedCarDataset}
              onCarDatasetSelect={setSelectedCarDataset}
              fuelType={fuelType}
              onFuelTypeChange={setFuelType}
              consumption={consumption}
              onConsumptionChange={setConsumption}
              consumptionGPL={consumptionGPL}
              onConsumptionGPLChange={setConsumptionGPL}
              consumptionUnit={consumptionUnit}
              onConsumptionUnitChange={setConsumptionUnit}
              fuelPrice={fuelPrice}
              onFuelPriceChange={setFuelPrice}
              customPetrolPrice={customPetrolPrice}
              onCustomPetrolPriceChange={setCustomPetrolPrice}
              customLpgPrice={customLpgPrice}
              onCustomLpgPriceChange={setCustomLpgPrice}
              fuelPrices={fuelPrices}
              hasMotoDiscount={hasMotoDiscount}
              onMotoDiscountToggle={() => setHasMotoDiscount(!hasMotoDiscount)}
              bifuelRatio={bifuelRatio}
              onBifuelRatioChange={setBifuelRatio}
              co2PerKm={co2PerKm}
              onCo2PerKmChange={setCo2PerKm}
            />

            {/* Riepilogo Costi su Mobile (visibile sotto i controlli) */}
            {activeRoute && (
              <div className="block lg:hidden">
                <CostSummary
                  route={activeRoute}
                  originName={activeRoute.originName || originName}
                  destName={activeRoute.destName || destName}
                  originCoords={originCoords}
                  destCoords={destCoords}
                  waypoints={waypoints}
                  avoidTolls={avoidTolls}
                  vehicle={selectedPreset}
                  selectedCarDataset={selectedCarDataset}
                  fuelType={fuelType}
                  customConsumption={consumption}
                  consumptionGPL={consumptionGPL}
                  bifuelRatio={bifuelRatio}
                  consumptionUnit={consumptionUnit}
                  customFuelPrice={fuelPrice}
                  co2PerKm={co2PerKm}
                  passengers={passengers}
                  onPassengersChange={setPassengers}
                  isRoundTrip={isRoundTrip}
                  onRoundTripToggle={() => setIsRoundTrip(!isRoundTrip)}
                  fuelPrices={fuelPrices}
                />
              </div>
            )}
          </div>

          {/* Colonna Destra: Mappa e Riepilogo Desktop (7 cols) */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Mappa Interattiva Leaflet con click sui segmenti */}
            <MapView
              start={originCoords}
              end={destCoords}
              waypoints={waypoints}
              routeGeometry={activeRoute?.geometry}
            />

            {/* Riepilogo Costi su Desktop */}
            {activeRoute && (
              <div className="hidden lg:block">
                <CostSummary
                  route={activeRoute}
                  originName={activeRoute.originName || originName}
                  destName={activeRoute.destName || destName}
                  originCoords={originCoords}
                  destCoords={destCoords}
                  waypoints={waypoints}
                  avoidTolls={avoidTolls}
                  vehicle={selectedPreset}
                  selectedCarDataset={selectedCarDataset}
                  fuelType={fuelType}
                  customConsumption={consumption}
                  consumptionGPL={consumptionGPL}
                  bifuelRatio={bifuelRatio}
                  consumptionUnit={consumptionUnit}
                  customFuelPrice={fuelPrice}
                  co2PerKm={co2PerKm}
                  passengers={passengers}
                  onPassengersChange={setPassengers}
                  isRoundTrip={isRoundTrip}
                  onRoundTripToggle={() => setIsRoundTrip(!isRoundTrip)}
                  fuelPrices={fuelPrices}
                />
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
