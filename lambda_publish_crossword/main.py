import boto3
import botocore
import json
import os
import logging
import datetime
import time
import urllib3
logger = logging.getLogger()
logger.setLevel(logging.INFO)

s3 = boto3.resource('s3')
cf = boto3.client('cloudfront')

TELEGRAM_BOT_TOKEN =os.environ.get("TELEGRAM_BOT_TOKEN")
TELEGRAM_CHAT_ID=os.environ.get("TELEGRAM_CHAT_ID")
CLOUDFRONT_DISTRIBUTION_ID = os.environ['CLOUDFRONT_DISTRIBUTION_ID']
SOURCE_BUCKET = os.environ['SOURCE_BUCKET']
DESTINATION_BUCKET = os.environ['DESTINATION_BUCKET']
SITE_URL = os.environ['SITE_URL']

def lambda_handler(event, context):
    logger.info("New files uploaded to the source bucket.")
        
    current_date = datetime.datetime.now()
    title = current_date.strftime("%Y-%m-%d")
    key = "crosswords/{}.json".format(title)
    latest_key = "crosswords/latest.json"
        
    source = {'Bucket': SOURCE_BUCKET, 'Key': key}
        
    try:
        response = s3.meta.client.copy(source, DESTINATION_BUCKET, key)
        response = s3.meta.client.copy(source, DESTINATION_BUCKET, latest_key)
        logger.info("File copied to the destination bucket successfully!")

        response = cf.create_invalidation(
            DistributionId=CLOUDFRONT_DISTRIBUTION_ID,
            InvalidationBatch={
                'Paths': {
                    'Quantity': 1,
                    'Items': ["/{}".format(latest_key)]
                },
                'CallerReference': str(time.time()).replace(".", "")
            }
        )
        logger.info("Successfully created invalidation {}".format(response['Invalidation']['Id']))

        date_str = current_date.strftime("%B %-d, %Y")
        http = urllib3.PoolManager()
        response = http.request("GET", f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage", fields={
            'chat_id': TELEGRAM_CHAT_ID,
            'parse_mode': 'Markdown',
            'text': f"New Xword SG puzzle published: [{date_str}]({SITE_URL}/?t={title})"
        })
        logger.info(response.data)

    except botocore.exceptions.ClientError as error:
        logger.error("There was an error copying the file to the destination bucket")
        print('Error Message: {}'.format(error))
        
    except botocore.exceptions.ParamValidationError as error:
        logger.error("Missing required parameters while calling the API.")
        print('Error Message: {}'.format(error))