# HaulCast

Weather-aware truck route planning for the contiguous United States. Compare routes by forecast risk at checkpoint arrival times and explore the corridor forecast from departure through +48 hours.

[Open the hosted demo](https://haulcast-zd6z.onrender.com/) and select **Plan Trip** to try the editable Chicago–Indianapolis example.

## Run locally

The deployment uses Python 3.12 and Node 22. Install dependencies, build the frontend and start Django.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
DJANGO_DEBUG=1 .venv/bin/python backend/manage.py runserver
```

Set `TOMTOM_API_KEY` in the server environment or in the ignored root `.env.local` file. Open [the local application](http://127.0.0.1:8000) and plan the editable Chicago–Indianapolis example. For frontend development, run `npm --prefix frontend run dev` with Django running.

## Hosted deployment

The [Render blueprint](render.yaml) builds the client and runs Django on one free HTTPS service. Set the TomTom key in Render’s secret environment. The blueprint generates the Django secret. The free service can take time to wake up after idle periods. Active trip snapshots expire when the service restarts or after their cache window.

## Routing and weather

TomTom is the primary truck router. Valhalla provides baseline routes on temporary primary failures. The app requests up to three distinct routes and shows the number the provider can supply. Open-Meteo provides weather and city/ZIP lookup. OpenFreeMap supplies the basemap and its attribution. The chosen cargo weight feeds weather risk rules. Truck routing uses a generic commercial vehicle profile. Checkpoints report estimated arrival weather, and the map timeline shows area-wide risk at the selected forecast hour.

See the [decision log](docs/decisions.md) and [release checks](docs/release-and-walkthrough.md) for scoring rules, assumptions, verification and walkthrough details.

## Tests

```sh
DJANGO_DEBUG=1 .venv/bin/python backend/manage.py test haulcast
npm --prefix frontend run build
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend test
```

Browser tests use a deterministic three-route trip and run against the production build. For the load-rule example used in the walkthrough, run `.venv/bin/python backend/manage.py test haulcast.test_planning.CheckpointRiskTests.test_three_route_recommendation_changes_after_one_pound -v 2` with `DJANGO_DEBUG=1`.
