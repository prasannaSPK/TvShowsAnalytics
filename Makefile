.PHONY: pipeline test serve all clean

all: pipeline test

pipeline:
	python3 pipeline/run_all.py

test:
	python3 -m unittest discover -s tests -v

serve:
	python3 server/app.py --port 8050

clean:
	rm -f data/raw/*.csv data/processed/*.db data/processed/*.json dashboard/data/*.json
