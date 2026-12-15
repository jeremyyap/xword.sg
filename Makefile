# Recipes run in /bin/sh, so load .env with "." rather than "source".
.PHONY: apply plan

apply:
	. ./.env && terraform -chdir=terraform apply

plan:
	. ./.env && terraform -chdir=terraform plan
